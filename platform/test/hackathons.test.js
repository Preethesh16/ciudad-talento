import {test} from 'node:test';
import assert from 'node:assert/strict';
import {point,uniqueEvents} from '../scripts/refresh-hackathons.js';
test('pins require regional coordinates and cannot silently become the city center',()=>{
  assert.equal(point(null,null),null);assert.equal(point('11','77'),null);
  assert.deepEqual(point('12.97','77.61'),[12.97,77.61]);
});
test('upcoming catalogue drops expired entries and prefers sourced coordinates in duplicates',()=>{
  const event={title:'Demo event',start:'2026-12-12T01:00:00Z',end:'2026-12-12T08:00:00Z',url:'https://example.com/event'};
  const mapped={...event,coordinates:[12.97,77.61],url:'https://example.net/event'};
  const rows=uniqueEvents([event,mapped,{...event,end:'2026-11-01T00:00:00Z'}],Date.parse('2026-12-08T00:00:00Z'));
  assert.equal(rows.length,1);assert.deepEqual(rows[0].coordinates,mapped.coordinates);assert.equal(rows[0].alsoListed[0].url,event.url);
});

import {collectPages,discoverSocial,registrationTarget} from '../scripts/refresh-hackathons.js';
test('fetches all reported pages with a moving offset, including a partly filled last page',async()=>{
  const stats={pages:0,scanned:0};const offsets=[];
  const rows=await collectPages(async(i,offset)=>{
    offsets.push(offset);return {rows:[[1,2],[3,4],[5]][i],more:i<2};
  },x=>x,stats);
  assert.deepEqual(offsets,[0,2,4]);assert.deepEqual(rows,[1,2,3,4,5]);assert.deepEqual(stats,{pages:3,scanned:5});
});
test('detects a repeated page instead of issuing endless discovery requests',async()=>{
  await assert.rejects(collectPages(async()=>({rows:[1],more:true}),x=>x,{pages:0,scanned:0}),/repeated/);
});
test('X discoveries must link directly to supported registration providers',()=>{
  assert.equal(registrationTarget('https://luma.com.example.com/abc'),null);
  assert.equal(registrationTarget('https://luma.com@localhost/abc'),null);
  assert.equal(registrationTarget('https://devpost.com:444/abc'),null);
  assert.deepEqual(registrationTarget('https://lu.ma/test-event?utm_source=thread'),{source:'Luma',url:'https://luma.com/test-event'});
});
test('X recent search follows a cursor and only admits confirmed event pages',async()=>{
  const stats={pages:0,scanned:0};const urls=[];
  const event={title:'Demo Hackathon',end:'2099-02-14T15:00:00Z',url:'https://luma.com/example'};
  const result=await discoverSocial(stats,[],{token:'test',request:async url=>{
    urls.push(new URL(url));return urls.length===1?{data:[{id:'123',entities:{urls:[{expanded_url:event.url},{expanded_url:'https://not-event.example.com'}]}}],meta:{next_token:'next'}}:{meta:{result_count:0}};
  },verify:async target=>target.url===event.url?event:null});
  assert.equal(result.length,1);assert.equal(urls[1].searchParams.get('next_token'),'next');assert.equal(result[0].source,'Luma');
  assert.equal(result[0].alsoListed[0].url,'https://x.com/i/web/status/123');
});
test('no X credential is explicitly distinguished from finding zero events',async()=>{
  const stats={pages:0,scanned:0};
  assert.deepEqual(await discoverSocial(stats,[],{token:'',request:()=>assert.fail('unexpected call')}),[]);
  assert.equal(stats.state,'not-configured');
});

import {campusListing} from '../scripts/refresh-hackathons.js';
test('college events require a local physical venue and keep staged fees',()=>{
  const row={'@type':'Event',name:'Campus hackathon',endDate:'2099-02-20',startDate:'2099-02-19',url:'https://eventopia.in/event/demo',
    location:[{'@type':'Place',name:'Engineering campus',address:{addressLocality:'Bengaluru'}},{'@type':'VirtualLocation'}],offers:{price:'0',priceCurrency:'INR'}};
  const fee='Screening is free. Finalists pay ₹1,000 per team.';
  const event=campusListing([row,{'@type':'FAQPage',mainEntity:[{name:'Is there a registration fee?',acceptedAnswer:{text:fee}}]}]);
  assert.equal(event.venue,'Engineering campus');assert.equal(event.fee,fee);assert.equal(event.coordinates,null);
  assert.equal(campusListing([{...row,eventAttendanceMode:'https://schema.org/OnlineEventAttendanceMode'}]),null);
  assert.equal(campusListing([{...row,eventStatus:'https://schema.org/EventCancelled'}]),null);
});
test('college events listed by final day and full date range merge across providers',()=>{
  const original={title:'Campus Hackathon',end:'2099-02-20T14:30:00Z',url:'https://example.org/event',source:'Unstop'};
  const listed={...original,start:'2099-02-18T18:30:00Z',end:'2099-02-20T18:29:59Z',url:'https://example.net/event',source:'Eventopia'};
  const [event,...duplicates]=uniqueEvents([original,listed]);assert.equal(duplicates.length,0);
  assert.equal(event.start,listed.start);assert.equal(event.alsoListed[0].url,listed.url);
});
test('month/year and edition labels merge on the same local date across sources',()=>{
  const published={title:'Example College Hack March 2099',start:'2099-03-12T04:00:00Z',end:'2099-03-12T10:00:00Z',source:'Eventopia',url:'https://example.org/campus'};
  const alternate={...published,title:'Example College Hack: March Edition',source:'Luma',url:'https://example.net/college'};
  assert.equal(uniqueEvents([published,alternate]).length,1);
  assert.equal(uniqueEvents([published,{...alternate,start:'2099-03-13T04:00:00Z',end:'2099-03-13T10:00:00Z'}]).length,2);
});
