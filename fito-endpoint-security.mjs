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
      && /^niumi-fito\.[a-z0-9-]+\.workers\.dev$/i.test(url.hostname);
  } catch {
    return false;
  }
}
