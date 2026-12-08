import {refreshDiscovery} from '../src/discovery-refresh.js';

try{
  console.log(JSON.stringify(await refreshDiscovery(),null,2));
}catch(error){
  console.error('Catalogue refresh failed:',error.message);
  process.exitCode=1;
}
