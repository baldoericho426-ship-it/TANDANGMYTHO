import * as THREE from 'three';

export type StartupProfile = 'standard' | 'lite';

export type BuildMilestoneId = 'engine' | 'world' | 'rides' | 'launch';

export interface BuildStageProgress {
  step: number;
  total: number;
  percent: number;
  milestone: BuildMilestoneId;
  label: string;
  detail: string;
  profile: StartupProfile;
}

export interface WebGLRendererInitResult {
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  resolvedProfile: StartupProfile;
  autoFallbackReason: string | null;
}

export const BUILD_MILESTONES: { id: BuildMilestoneId; label: string }[] = [
  { id: 'engine', label: 'Engine' },
  { id: 'world', label: 'Park Grounds' },
  { id: 'rides', label: 'Mythic Rides' },
  { id: 'launch', label: 'First Frame' },
];

/**
 * Safely probes the active WebGL renderer string to detect software rasterizers
 * (SwiftShader, llvmpipe, WARP) without holding onto a live WebGL context.
 */
export function detectSoftwareWebGL(): {
  supported: boolean;
  isSoftwareGl: boolean;
  rendererLabel: string;
} {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true, rendererLabel: 'Unavailable' };
  }

  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try {
    canvas = document.createElement('canvas');
    gl =
      (canvas.getContext('webgl2', {
        failIfMajorPerformanceCaveat: false,
      }) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', {
        failIfMajorPerformanceCaveat: false,
      }) as WebGLRenderingContext | null);

    if (!gl) {
      return { supported: false, isSoftwareGl: true, rendererLabel: 'WebGL Disabled' };
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererLabel = String(gl.getParameter(param) || 'WebGL');
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic/i.test(
      rendererLabel
    );

    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, isSoftwareGl, rendererLabel };
  } catch {
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore cleanup errors on probe canvas
    }
    return { supported: true, isSoftwareGl: false, rendererLabel: 'WebGL' };
  }
}

/**
 * Creates a Three.js WebGLRenderer with automatic progressive fallback to a
 * lighter startup configuration whenever a desktop browser or GPU struggles
 * with high-performance or antialiased WebGL context creation.
 */
export function createResilientWebGLRenderer(
  requestedProfile: StartupProfile
): WebGLRendererInitResult {
  const probe = detectSoftwareWebGL();
  const isSoftwareGl = probe.isSoftwareGl;

  // Attempt 1: Standard profile on hardware GPU
  if (requestedProfile === 'standard' && !isSoftwareGl) {
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        stencil: false,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });
      return {
        renderer,
        isSoftwareGl: false,
        resolvedProfile: 'standard',
        autoFallbackReason: null,
      };
    } catch (err) {
      console.warn('Standard WebGLRenderer startup failed, auto-falling back to Lighter mode:', err);
    }
  }

  // Attempt 2: Lighter startup profile (low-power, no MSAA, mediump precision)
  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      stencil: false,
      powerPreference: 'low-power',
      precision: 'mediump',
      failIfMajorPerformanceCaveat: false,
    });
    const autoFallbackReason =
      requestedProfile === 'standard'
        ? isSoftwareGl
          ? 'Software WebGL detected — started in Lighter Mode for smoother responsiveness.'
          : 'Auto-switched to Lighter Startup after standard WebGL initialization struggled.'
        : null;
    return {
      renderer,
      isSoftwareGl,
      resolvedProfile: 'lite',
      autoFallbackReason,
    };
  } catch (err) {
    console.warn('Lighter WebGLRenderer startup failed, attempting minimal compatibility context:', err);
  }

  // Attempt 3: Bare compatibility WebGL context
  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      depth: true,
      stencil: false,
      failIfMajorPerformanceCaveat: false,
    });
    return {
      renderer,
      isSoftwareGl: true,
      resolvedProfile: 'lite',
      autoFallbackReason:
        'Auto-switched to Compatibility Lighter Startup for this browser and GPU.',
    };
  } catch (finalErr) {
    const detail = finalErr instanceof Error ? finalErr.message : String(finalErr);
    throw new Error(
      `Your browser could not initialize a WebGL 3D context (${detail || 'WebGL unavailable'}). Enable hardware acceleration or retry in Lighter Mode.`
    );
  }
}

/**
 * Yields control back to the browser so the loading overlay can paint updated
 * progress between heavy 3D build stages. Uses a timeout race so tabs opened
 * in the background never stall waiting on paused requestAnimationFrame ticks.
 */
export function yieldToBrowserPaint(maxWaitMs = 40): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(finish, maxWaitMs);
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        window.clearTimeout(timer);
        window.setTimeout(finish, 0);
      });
    }
  });
}
