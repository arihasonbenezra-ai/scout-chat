// Keep capture.js in control of time unless the gallery requested playback.
if (new URLSearchParams(location.search).has('preview')) {
  document.documentElement.classList.add('preview');
  function fitScreen() {
    document.body.style.transform = 'scale('+Math.min(innerWidth/1080,innerHeight/1920)+') translate(-50%,-50%)';
  }
  window.addEventListener('resize',fitScreen);
  fitScreen();
  const duration = window.TOTAL || WIN[WIN.length-1][1];
  let elapsed = 0, start, frame;
  function tick(now) {
    elapsed = ((now-start)/1000)%duration;
    seek(elapsed);
    frame = requestAnimationFrame(tick);
  }
  function toggle() {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = null;
    } else {
      start = performance.now()-elapsed*1000;
      frame = requestAnimationFrame(tick);
    }
  }
  document.addEventListener('click',toggle);
  document.addEventListener('keydown',event=>{
    if (event.key===' ') {
      event.preventDefault();
      toggle();
    }
  });
  document.fonts.ready.then(()=>{
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      elapsed = 1.8;
      seek(elapsed);
    } else toggle();
  });
}
