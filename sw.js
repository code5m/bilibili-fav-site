// Service Worker - 视架
const CACHE_NAME = 'shijia-cache-v1';
const OFFLINE_URL = 'index.html';

// 需要缓存的核心资源
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './db.js',
  './data.js',
  './manifest.json',
];

// 安装时缓存核心资源
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(CORE_ASSETS).catch(() => {
          // 单个资源失败不影响整体安装
          return Promise.all(
            CORE_ASSETS.map(url =>
              cache.add(url).catch(() => null)
            )
          );
        });
      })
      .then(() => self.skipWaiting())
  );
});

// 激活时清理旧缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        );
      })
      .then(() => self.clients.claim())
  );
});

// 拦截请求：缓存优先策略
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // 只缓存 GET 请求
  if (request.method !== 'GET') return;

  // 跨域请求不缓存（比如B站图片、视频）
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    caches.match(request)
      .then((cachedResponse) => {
        // 有缓存就返回缓存，同时更新缓存
        if (cachedResponse) {
          // 后台更新缓存
          fetch(request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, networkResponse.clone());
              });
            }
          }).catch(() => {
            // 更新失败不影响用户体验
          });
          return cachedResponse;
        }

        // 没有缓存就从网络获取，并缓存
        return fetch(request)
          .then((networkResponse) => {
            if (!networkResponse || networkResponse.status !== 200) {
              return networkResponse;
            }
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseToCache);
            });
            return networkResponse;
          })
          .catch(() => {
            // 网络失败时，如果是导航请求，返回离线页面
            if (request.mode === 'navigate') {
              return caches.match(OFFLINE_URL);
            }
            return new Response('离线状态', { status: 503 });
          });
      })
  );
});

// 接收来自页面的消息
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
