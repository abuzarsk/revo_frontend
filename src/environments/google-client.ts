/**
 * Google OAuth web client IDs (public in the browser).
 * Must match Authorized JavaScript origins in Google Cloud Console:
 * - development: http://localhost:<port>
 * - production: https://revo.pinnaci.com
 * Do not put client secrets in this frontend file.
 */
export const googleClientIds = {
  development: '185149747283-cmdje1nnddlcvhi8stnc7ehqgusutp82.apps.googleusercontent.com',
  production: '185149747283-i3ihtbu0gslq84u4k13r0bo9o66icmp6.apps.googleusercontent.com',
};

export const googleSecret = {
  development: '',
  production: '',
};
