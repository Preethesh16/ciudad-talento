const links=[...document.querySelectorAll('.sectionNav a')];
function showSection(){
  const active=links.find(link=>link.hash===location.hash)||links[0];
  for(const link of links){
    document.querySelector(link.hash).hidden=link!==active;
    if(link===active)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange',showSection);
showSection();
