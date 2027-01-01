/* PrepPilot — hand-written equivalents: CSS 3D tilt (not Three.js),
   IntersectionObserver reveal (not GSAP). Login card only. */
(function(){var reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
var fine=matchMedia('(pointer: fine)').matches;
var card=document.querySelector('.login-card,.auth-card,.login-panel');if(!card)return;
if(!reduced){card.classList.add('dm-reveal');
if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('dm-in');io.disconnect();}});},{threshold:.05,rootMargin:'80px'});io.observe(card);}
else card.classList.add('dm-in');}
if(reduced||!fine)return;var raf=null;
card.addEventListener('pointermove',function(ev){if(raf)return;raf=requestAnimationFrame(function(){raf=null;var r=card.getBoundingClientRect();
var x=(ev.clientX-r.left)/r.width-.5,y=(ev.clientY-r.top)/r.height-.5;
card.style.setProperty('--dm-ry',(x*8).toFixed(2)+'deg');card.style.setProperty('--dm-rx',(-y*8).toFixed(2)+'deg');});});
card.addEventListener('pointerleave',function(){card.style.setProperty('--dm-rx','0deg');card.style.setProperty('--dm-ry','0deg');});
})();
