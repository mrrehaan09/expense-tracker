const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let scriptLoadPromise = null;
let overrideGisAdapter = null;
let initializedClientId = '';
let activeResponseHandler = null;

/**
 * Allows automated tests to inject a deterministic Google Identity Services stub
 * without making outbound requests to accounts.google.com.
 */
export function setGoogleIdentityAdapter(adapter) {
  overrideGisAdapter = adapter || null;
}

export function resetGoogleIdentityLoaderForTests() {
  scriptLoadPromise = null;
  overrideGisAdapter = null;
  initializedClientId = '';
  activeResponseHandler = null;
}

/**
 * Dynamically loads Google Identity Services once and resolves `window.google.accounts.id`.
 */
export function loadGoogleIdentityServices({ doc = globalThis.document, win = globalThis.window } = {}) {
  if (overrideGisAdapter) {
    return Promise.resolve(overrideGisAdapter);
  }

  if (win?.google?.accounts?.id) {
    return Promise.resolve(win.google.accounts.id);
  }

  if (!doc) {
    return Promise.reject(new Error('Google Identity Services requires a browser document.'));
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existingScript = doc.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`);

    const finishResolve = () => {
      if (win?.google?.accounts?.id) {
        resolve(win.google.accounts.id);
      } else {
        scriptLoadPromise = null;
        reject(new Error('Google Sign-In SDK loaded without identity services support.'));
      }
    };

    const finishError = () => {
      scriptLoadPromise = null;
      reject(
        new Error(
          'Unable to load Google Sign-In script. Please check your network or content blocker.'
        )
      );
    };

    if (existingScript) {
      existingScript.addEventListener('load', finishResolve, { once: true });
      existingScript.addEventListener('error', finishError, { once: true });
      if (win?.google?.accounts?.id) {
        finishResolve();
      }
      return;
    }

    const script = doc.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = finishResolve;
    script.onerror = finishError;
    doc.head.appendChild(script);
  });

  return scriptLoadPromise;
}

/**
 * Initializes Google Identity Services once per client ID and renders the official
 * Google Sign-In button safely under React StrictMode double-mounts.
 */
export async function mountGoogleSignInButton({
  container,
  clientId,
  text = 'continue_with',
  width,
  onCredential,
  onError,
  shouldAbort,
  loader = loadGoogleIdentityServices,
}) {
  if (!clientId) {
    return { mounted: false, reason: 'MISSING_CLIENT_ID', cleanup: () => {} };
  }

  if (!container) {
    return { mounted: false, reason: 'MISSING_CONTAINER', cleanup: () => {} };
  }

  let cancelled = false;
  const isAborted = () => cancelled || Boolean(shouldAbort?.());

  try {
    const gisId = await loader();
    if (isAborted() || !container) {
      return { mounted: false, reason: 'CANCELLED', cleanup: () => {} };
    }

    // Always route GIS credentials to the latest mounted button's handler
    activeResponseHandler = (response) => {
      if (isAborted()) return;
      const credential = typeof response?.credential === 'string' ? response.credential.trim() : '';
      if (!credential) {
        onError?.(new Error('Google did not return a valid identity credential.'));
        return;
      }
      onCredential?.(credential);
    };

    // Call gisId.initialize() only once per Client ID to avoid GIS_LOGGER warnings & races
    if (initializedClientId !== clientId) {
      gisId.initialize({
        client_id: clientId,
        callback: (response) => activeResponseHandler?.(response),
        ux_mode: 'popup',
      });
      initializedClientId = clientId;
    }

    // Use a dedicated child wrapper in the DOM when supported so prior aborted cleanup never clobbers remounts
    let mountTarget = container;
    let slotEl = null;
    if (typeof container.ownerDocument?.createElement === 'function' && typeof container.replaceChildren === 'function') {
      slotEl = container.ownerDocument.createElement('div');
      slotEl.className = 'w-full flex justify-center';
      container.replaceChildren(slotEl);
      mountTarget = slotEl;
    } else {
      container.innerHTML = '';
    }

    const renderOptions = {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text,
      logo_alignment: 'left',
    };
    if (width) {
      renderOptions.width = width;
    }

    gisId.renderButton(mountTarget, renderOptions);

    return {
      mounted: true,
      reason: null,
      cleanup: () => {
        cancelled = true;
        if (slotEl) {
          slotEl.remove();
        } else if (container) {
          container.innerHTML = '';
        }
      },
    };
  } catch (err) {
    if (!isAborted()) {
      onError?.(err);
    }
    return { mounted: false, reason: 'LOAD_ERROR', error: err, cleanup: () => {} };
  }
}
