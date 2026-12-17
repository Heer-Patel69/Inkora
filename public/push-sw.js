self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('PrintFlix · Shop update',{
  body:'Your shop has a new update. Open your dashboard to review it.',
  icon:'/logo.svg',tag:'printflix-shop'
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil(clients.openWindow('/merchant/overview'))
})
