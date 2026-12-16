// Offline use, shared by every page of the site (the guide and
// conditions/). It registers the site's service worker, which keeps the
// guide and the conditions page for use without a connection, and reports
// in the page's #offline-status element when the saved copy was refreshed
// or could not be saved. The worker is found next to this file, so a page
// in a subfolder includes it as <script src="../offline.js">.
(function() {
const serviceWorkerUrl = new URL('service-worker.js', document.currentScript.src).href;
const offlineStatus = document.getElementById('offline-status');

function sendOfflineMessage(worker, message) {
  return new Promise(function(resolve, reject) {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(function() {
      channel.port1.close();
      reject(new Error('Offline request timed out.'));
    }, 600000);

    channel.port1.onmessage = function(event) {
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve(event.data);
    };
    worker.postMessage(message, [channel.port2]);
  });
}

function waitForActiveWorker(registration) {
  const worker = registration.installing || registration.waiting;
  if (!worker) {
    return Promise.resolve(registration.active);
  }
  if (worker.state === 'activated') {
    return Promise.resolve(worker);
  }

  return new Promise(function(resolve, reject) {
    let settled = false;
    function settle() {
      if (settled) {
        return;
      }
      if (worker.state === 'activated') {
        settled = true;
        resolve(worker);
      } else if (worker.state === 'redundant') {
        settled = true;
        reject(new Error('The service worker update was replaced.'));
      }
    }

    worker.addEventListener('statechange', settle);
    settle();
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register(serviceWorkerUrl)
      .then(function(registration) {
        return navigator.serviceWorker.ready.then(function(readyRegistration) {
          return waitForActiveWorker(readyRegistration || registration);
        });
      })
      .then(function(worker) {
        if (!worker) {
          throw new Error('No active service worker.');
        }
        return sendOfflineMessage(worker, { type: 'CHECK_OFFLINE_VERSION' });
      })
      .then(function(state) {
        if (state.updated) {
          offlineStatus.textContent = 'Ο οδηγός ενημερώθηκε για χρήση εκτός σύνδεσης.';
          offlineStatus.hidden = false;
          window.setTimeout(function() { offlineStatus.hidden = true; }, 6000);
        }
      })
      .catch(function() {
        offlineStatus.textContent = 'Δεν ήταν δυνατή η αποθήκευση του οδηγού για χρήση εκτός σύνδεσης.';
        offlineStatus.hidden = false;
      });
  });
}
})();
