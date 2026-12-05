(() => {
  const section = document.querySelector('#experience[data-node-id="514:38613"]');
  if (!section || !window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    const pieces = section.querySelectorAll('.experience-background-agent,.figma-experience-heading h2,.figma-wordmark-parts,.figma-experience-agent,.prototype-mirror,.stage-links');
    gsap.timeline({scrollTrigger:{trigger: section,start:'top 83%',once:true},defaults:{duration:.85,ease:'power3.out'}})
      .from(pieces,{y:64,opacity:0,stagger:.10,clearProps:'transform,opacity'});
  });
})();
