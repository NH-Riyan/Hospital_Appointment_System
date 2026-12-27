// React Router gives every freshly loaded page the same "default" key, so a page opened
// by URL inherited the scroll of the last page loaded that way. Key those by path instead.
export const scrollKey = (location) =>
  location.key === "default" ? `default:${location.pathname}` : location.key;
