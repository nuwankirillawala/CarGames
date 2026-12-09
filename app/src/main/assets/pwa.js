// Web (iPhone home-screen) extras. Does nothing inside the Android app, which loads file:// pages.
(function () {
  if (!/^https?:$/.test(location.protocol)) return;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  document.addEventListener('DOMContentLoaded', function () {
    // There is no back button in a home-screen app, so add a way back to the game list.
    var card = document.querySelector('#menu .card');
    if (card) {
      var a = document.createElement('a');
      a.className = 'chip'; a.href = 'index.html'; a.textContent = '← All games';
      a.style.cssText = 'display:flex;align-items:center;justify-content:center;text-decoration:none';
      card.appendChild(a);
    }
    var foot = document.querySelector('.f');
    if (foot && /back/i.test(foot.textContent)) foot.textContent = 'Tap “All games” in a game’s menu to come back here';
  });
})();
