// Sent: the error with its message, the stack and the URL without its query. Turn more on only after checking what it carries.
export const sentryOptions = {
  // Breadcrumbs would carry console and log lines.
  maxBreadcrumbs: 0,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    stackFrameVariables: false,
    databaseQueryData: false,
  },
};
