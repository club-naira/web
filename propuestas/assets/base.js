document.documentElement.classList.add('js');
addEventListener('DOMContentLoaded',()=>{
  const cab=document.querySelector('.cab'),m=document.querySelector('.menu');
  m.onclick=()=>m.setAttribute('aria-expanded',cab.classList.toggle('abierta'));
  cab.querySelectorAll('nav a').forEach(a=>a.onclick=()=>{cab.classList.remove('abierta');m.setAttribute('aria-expanded',false)});
  const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}}),{rootMargin:'0px 0px -6% 0px'});
  document.querySelectorAll('.ver').forEach((e,i)=>{e.style.transitionDelay=(i%4)*70+'ms';io.observe(e)});
});
