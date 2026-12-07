const ignored=new Set('the and for are you may with our your about from that this they have has will was were can role work team into across using we their also'.split(' '));

export function terms(text){
  const tokens=String(text??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]{2,}/gu)||[];
  return [...new Set(tokens.map(term=>term.replace(/[.-]+$/g,'')).filter(term=>term&&!ignored.has(term)))];
}

export function roleTextCoverage(resumeText,job){
  const expected=terms([job?.title,job?.description].filter(Boolean).join(' '));
  const present=new Set(terms(resumeText));
  const matched=expected.filter(term=>present.has(term));
  return {matched,total:expected.length,percent:expected.length?Math.round(100*matched.length/expected.length):null};
}
