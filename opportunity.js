export const opportunities = {
  outcom:{ title:'Software Engineering Intern', type:'Internship', url:'https://www.outcom.ai/careers/software-engineering-intern' },
  'reo-dev':{ title:'GTM Engineer', type:'Full time', url:'https://jobs.ashbyhq.com/reo-dev/32ddb864-06d0-4e43-9efe-36ac620a9618' },
  wrkwrk:{ title:'Community, marketing & operations', type:'Company listings', url:'https://www.wrkwrk.in/careers' },
  makewave:{ title:'Social media and community', type:'Company listing', url:'https://makewave.in/join' }
};

export function distanceKm(from, to) {
  const radians = Math.PI / 180;
  const [firstLatitude,firstLongitude]=from.map((value)=>value*radians);
  const [secondLatitude,secondLongitude]=to.map((value)=>value*radians);
  const angle = Math.sin((secondLatitude-firstLatitude)/2)**2
    + Math.cos(firstLatitude)*Math.cos(secondLatitude)*Math.sin((secondLongitude-firstLongitude)/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,angle))));
}

export function formatDistance(distance) {
  const digits=distance<10?1:0;
  return distance.toLocaleString('en-IN',{minimumFractionDigits:digits,maximumFractionDigits:digits})+' km';
}
