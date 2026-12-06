/**
 * Google Identity Services (GIS) client-side OAuth 2.0 helper for static SPAs.
 * Uses only the public VITE_GOOGLE_CLIENT_ID — no client secret required.
 */

export interface GoogleUserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  accessToken: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClientError {
  type: 'popup_closed' | 'popup_failed_to_open' | 'unknown';
  message?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleOAuth2Namespace {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: GoogleTokenClientError) => void;
  }) => GoogleTokenClient;
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOAuth2Namespace;
      };
    };
  }
}

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const SCRIPT_LOAD_TIMEOUT_MS = 10000;

export const getGoogleClientId = (): string => {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
};

export const isGoogleOAuthConfigured = (): boolean => {
  return getGoogleClientId().length > 0;
};

let gisLoadPromise: Promise<GoogleOAuth2Namespace> | null = null;

/**
 * Ensures the Google Identity Services script is loaded and returns `google.accounts.oauth2`.
 */
export const loadGoogleOAuthClient = (): Promise<GoogleOAuth2Namespace> => {
  const existing = window.google?.accounts?.oauth2;
  if (existing) {
    return Promise.resolve(existing);
  }

  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<GoogleOAuth2Namespace>((resolve, reject) => {
    const startTime = Date.now();

    const waitForGlobal = () => {
      const oauth2 = window.google?.accounts?.oauth2;
      if (oauth2) {
        resolve(oauth2);
        return;
      }
      if (Date.now() - startTime >= SCRIPT_LOAD_TIMEOUT_MS) {
        gisLoadPromise = null;
        reject(new Error('Google Sign-In timed out. Check your internet connection and try again.'));
        return;
      }
      window.setTimeout(waitForGlobal, 100);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`
    );

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onerror = () => {
        gisLoadPromise = null;
        reject(
          new Error(
            'Unable to load Google Sign-In. You appear to be offline or an extension blocked Google scripts.'
          )
        );
      };
      document.head.appendChild(script);
    }

    waitForGlobal();
  });

  return gisLoadPromise;
};

/**
 * Prompts the user with Google's OAuth 2.0 popup and resolves with their profile.
 */
export const signInWithGoogle = async (): Promise<GoogleUserProfile> => {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Google OAuth is not configured yet. Add VITE_GOOGLE_CLIENT_ID to your environment or GitHub repository variables and redeploy.'
    );
  }

  const oauth2 = await loadGoogleOAuthClient();

  const accessToken = await new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error_description ||
                response.error ||
                'Google authentication did not return an access token.'
            )
          );
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          reject(new Error('Google sign-in popup was closed before completing.'));
        } else if (err.type === 'popup_failed_to_open') {
          reject(new Error('Sign-in popup was blocked by your browser. Please allow popups for this site.'));
        } else {
          reject(new Error(err.message || 'Google sign-in failed. Please try again.'));
        }
      },
    });

    tokenClient.requestAccessToken({ prompt: 'select_account' });
  });

  const userInfoRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!userInfoRes.ok) {
    throw new Error('Failed to fetch your Google profile information.');
  }

  const profileData = (await userInfoRes.json()) as {
    sub?: string;
    name?: string;
    email?: string;
    picture?: string;
  };

  if (!profileData.sub || !profileData.email) {
    throw new Error('Google account response did not include required email details.');
  }

  return {
    id: profileData.sub,
    name: profileData.name?.trim() || profileData.email.split('@')[0],
    email: profileData.email.toLowerCase(),
    avatarUrl: profileData.picture,
    accessToken,
  };
};

/**
 * Best-effort revocation of the active Google OAuth access token on sign-out.
 */
export const revokeGoogleSession = (accessToken: string | null): void => {
  if (!accessToken) return;
  try {
    window.google?.accounts?.oauth2?.revoke(accessToken);
  } catch {
    // Ignore errors during offline logout
  }
};
