/** Stop happy-dom from opening a real socket when a docs link points at this app. */
export function mockHappyFetch(): void {
  const browser = (window as Window & { happyDOM?: { settings: { navigation?: { disableChildPageNavigation?: boolean; disableMainFrameNavigation?: boolean }; fetch?: { interceptor?: { beforeAsyncRequest?: () => Promise<Response> } } } } }).happyDOM;
  if (!browser?.settings) return;
  browser.settings.navigation = {
    ...browser.settings.navigation,
    disableChildPageNavigation: true,
    disableMainFrameNavigation: true,
  };
  browser.settings.fetch = {
    ...browser.settings.fetch,
    interceptor: {
      beforeAsyncRequest: async () => new Response("", { status: 200, headers: { "Content-Type": "text/plain" } }),
    },
  };
}
