const PREFIX = '/service/'; // The prefix for your proxied URLs

// Install event: Cache the core files if necessary, or just activate
self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(clients.claim());
});

// The core logic: Fetch requests
self.addEventListener('fetch', (event) => {
    // 1. Check if the request is meant for the proxy
    // We look for our specific prefix
    if (event.request.url.startsWith(location.origin + PREFIX)) {
        
        event.respondWith((async () => {
            // 2. Decode the URL
            // In a real app, you would use Base64 or XOR encoding here to hide the URL
            // For this example, we'll just strip the prefix to get the target.
            // Example: /service/https://google.com -> https://google.com
            
            const rawUrl = event.request.url.slice((location.origin + PREFIX).length);
            const targetUrl = decodeURIComponent(rawUrl);

            // 3. Initiate the fetch from the browser
            // We use 'mode: cors' because we are fetching cross-origin
            // Note: This only works if the target site allows CORS or uses a CORS proxy.
            // Since we can't use a node server on Vercel, we rely on the fact that
            // many sites allow GET requests, or we accept limitations for POSTs.
            
            try {
                const response = await fetch(targetUrl, {
                    method: event.request.method,
                    headers: event.request.headers,
                    body: event.request.body,
                    redirect: 'follow'
                });

                // 4. Clone the response to modify it
                const newResponse = new Response(response.body, response);

                // 5. Fix Headers (Critical for static hosts)
                // We must remove CSP (Content Security Policy) or the site won't load scripts
                newResponse.headers.set('Access-Control-Allow-Origin', '*');
                newResponse.headers.delete('content-security-policy');
                newResponse.headers.delete('x-frame-options');

                // 6. Inject Rewriter Script
                // This ensures that when the user clicks a link inside the proxied page,
                // it goes through your proxy, not directly to the internet.
                const contentType = newResponse.headers.get('content-type');
                if (contentType && contentType.includes('text/html')) {
                    const originalText = await response.text();
                    const injectedScript = `
                        <script>
                            // Simple URL Rewriter
                            (function() {
                                // Rewrite links on the page
                                document.querySelectorAll('a[href], form[action], img[src], script[src]').forEach(el => {
                                    const attr = el.getAttribute('href') || el.getAttribute('action') || el.getAttribute('src');
                                    if(attr && !attr.startsWith('http') && !attr.startsWith('data:') && !attr.startsWith('${PREFIX}')) {
                                        // Convert relative URLs to absolute proxied URLs
                                        const absoluteUrl = new URL(attr, '${targetUrl}').href;
                                        const newAttr = '${PREFIX}' + encodeURIComponent(absoluteUrl);
                                        if(el.hasAttribute('href')) el.setAttribute('href', newAttr);
                                        if(el.hasAttribute('action')) el.setAttribute('action', newAttr);
                                        if(el.hasAttribute('src')) el.setAttribute('src', newAttr);
                                    }
                                });
                            })();
                        </script>
                    `;
                    
                    // Inject script at the end of body
                    const modifiedText = originalText.replace('</body>', injectedScript + '</body>');
                    return new Response(modifiedText, {
                        headers: newResponse.headers
                    });
                }

                return newResponse;

            } catch (err) {
                return new Response("Proxy Error: " + err.message, { status: 500 });
            }
        })());
    }
});
