import { useEffect, useRef, useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import { getGoogleClientId } from '../utils/authHelpers';
import { mountGoogleSignInButton } from '../utils/googleIdentity';

function GoogleColorMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default function GoogleSignInButton({
  onCredential,
  onError,
  disabled = false,
  loading = false,
  text = 'continue_with',
  dividerLabel = 'or continue with Google',
  showDivider = true,
  unavailableLabel = 'Google Sign-In unavailable',
}) {
  const clientId = getGoogleClientId();
  const hostRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const disabledRef = useRef(disabled);
  const inFlightRef = useRef(false);

  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState('');

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
    disabledRef.current = disabled;
  }, [onCredential, onError, disabled]);

  useEffect(() => {
    inFlightRef.current = Boolean(loading);
  }, [loading]);

  useEffect(() => {
    if (!clientId || !hostRef.current) return undefined;

    let cleanupFn = () => {};
    let isDisposed = false;

    const containerWidth = Math.max(
      220,
      Math.min(380, Math.floor(hostRef.current.getBoundingClientRect().width || 320))
    );

    mountGoogleSignInButton({
      container: hostRef.current,
      clientId,
      text,
      width: containerWidth,
      shouldAbort: () => isDisposed,
      onCredential: async (credential) => {
        if (inFlightRef.current || disabledRef.current) return;
        inFlightRef.current = true;
        try {
          await onCredentialRef.current?.(credential);
        } finally {
          inFlightRef.current = false;
        }
      },
      onError: (err) => {
        if (isDisposed) return;
        const msg =
          err?.message || 'Unable to load Google Sign-In right now. Please try email login.';
        setSdkError(msg);
        onErrorRef.current?.(msg);
      },
    }).then((result) => {
      if (isDisposed) {
        result?.cleanup?.();
        return;
      }
      cleanupFn = result?.cleanup || (() => {});
      setSdkReady(Boolean(result?.mounted));
      if (result?.mounted) {
        setSdkError('');
      }
    });

    return () => {
      isDisposed = true;
      cleanupFn();
    };
  }, [clientId, text]);

  const isBlocked = disabled || loading;

  return (
    <div className="space-y-3">
      {showDivider && (
        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-[#263238]/[0.10]" />
          <span className="shrink mx-3 text-[11px] font-semibold text-[#7B8490] uppercase tracking-wider">
            {dividerLabel}
          </span>
          <div className="flex-grow border-t border-[#263238]/[0.10]" />
        </div>
      )}

      {!clientId ? (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full py-2.5 px-4 rounded-xl glass-secondary border border-[#263238]/12 text-xs font-semibold text-[#6E7A87] flex items-center justify-center gap-2.5 opacity-65 cursor-not-allowed"
          >
            <GoogleColorMark />
            <span>{unavailableLabel}</span>
          </button>
          <p className="text-[11px] text-center text-[#7B8490]">
            Google authentication is disabled until <code className="font-mono text-[10px]">VITE_GOOGLE_CLIENT_ID</code> is configured.
          </p>
        </div>
      ) : sdkError ? (
        <div className="p-2.5 rounded-xl bg-[#FFF4EA]/85 border border-[#F2A65A]/45 text-[11px] font-medium text-[#9A420F] flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E87935]" />
          <span>{sdkError}</span>
        </div>
      ) : (
        <div className="relative">
          <div
            ref={hostRef}
            className={`w-full min-h-[42px] flex items-center justify-center rounded-xl transition-opacity ${
              isBlocked ? 'opacity-50 pointer-events-none select-none' : ''
            }`}
            aria-busy={loading}
          />
          {!sdkReady && !loading && (
            <div className="py-2.5 px-4 rounded-xl glass-secondary text-xs font-semibold text-[#5C6672] flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E87935]" />
              <span>Loading Google Sign-In...</span>
            </div>
          )}
          {loading && (
            <div className="mt-2 py-1.5 px-3 rounded-xl glass-secondary text-[11px] font-semibold text-[#C85D1A] flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E87935]" />
              <span>Verifying Google account...</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
