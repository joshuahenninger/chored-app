// Shows notifications while Chored is closed. It has nothing to do with how the page loads.

self.addEventListener('push', (event) => {
	const { title, body } = event.data.json().notification;
	event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon-192.png', badge: '/badge.png' }));
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	event.waitUntil(open());
});

async function open() {
	const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
	return page ? page.focus() : self.clients.openWindow('/');
}
