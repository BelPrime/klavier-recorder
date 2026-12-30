// Notensatz mit Verovio (LGPL-3.0) in einem eigenen Thread.
import createModule from 'verovio/wasm';import {VerovioToolkit} from 'verovio/esm';
let ready;const COMMON={header:'none',footer:'none',font:'Bravura',svgViewBox:false,mnumInterval:0};
onmessage=async({data:{id,xml,mode}})=>{try{
  ready??=createModule().then(m=>new VerovioToolkit(m));const tk=await ready;tk.resetOptions();
  if(mode==='line')tk.setOptions({...COMMON,breaks:'none',adjustPageWidth:true,adjustPageHeight:true,pageMarginLeft:0,pageMarginRight:0,pageMarginTop:0,pageMarginBottom:0,scale:40,spacingNonLinear:.75,spacingLinear:.3,condense:'none'});
  else tk.setOptions({...COMMON,header:'auto',breaks:'auto',pageWidth:2100,pageHeight:2970,pageMarginLeft:130,pageMarginRight:130,pageMarginTop:130,pageMarginBottom:130,scale:100,unit:8,svgViewBox:true,justifyVertically:false});
  if(!tk.loadData(xml))throw Error('Notensatz fehlgeschlagen');
  const n=tk.getPageCount(),pages=[];for(let i=1;i<=n;i++)pages.push(tk.renderToSVG(i));postMessage({id,pages})}
  catch(e){postMessage({id,error:String(e?.message||e)})}};
