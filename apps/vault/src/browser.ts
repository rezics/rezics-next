// Only the browser's built-in client owns the account route. The standalone
// extension keeps its own server selection and device identity.
export const browserClient = import.meta.env.MODE === 'extension' && import.meta.env.VITE_REZICS_BROWSER === 'true';
export const browserSync = 'https://vault-api.rezics.com';
export const accountEntry = browserClient && location.hash === '#account';
