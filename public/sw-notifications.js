self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const expenseId = notification && notification.data ? notification.data.expenseId : undefined;
  notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus().then(() => {
            if (expenseId) {
              client.postMessage({ type: 'RAJA_RASA_OPEN_EXPENSE', expenseId });
            }
            return client;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
      return undefined;
    })
  );
});
