export function isAllowedFitoEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && !url.username
      && !url.password
      && !url.port
      && !url.search
      && !url.hash
      && (url.pathname === "/" || url.pathname === "")
      // Accept niumi-fito and numbered deployments such as niumi-fito2/niumi-fito3.
      && /^niumi-fito[0-9]*\.erickgm55\.workers\.dev$/i.test(url.hostname);
  } catch {
    return false;
  }
}
