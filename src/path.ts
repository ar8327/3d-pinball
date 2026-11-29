// Arc-length lookup shared by mechanics and render placement. Curve parameter is not distance.
export function arcPath(curve:(t:number)=>{x:number;y:number;z?:number},samples=1024){
  const points=Array.from({length:samples+1},(_,i)=>{const p=curve(i/samples);return {...p,z:p.z??0}})
  const lengths=[0]
  for(let i=1;i<=samples;i++)lengths.push(lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y,points[i].z-points[i-1].z))
  const length=lengths[samples]
  const at=(distance:number)=>{
    const d=Math.max(0,Math.min(length,distance))
    let lo=0,hi=samples
    while(hi-lo>1){const mid=(lo+hi)>>1;if(lengths[mid]<d)lo=mid;else hi=mid}
    const k=(d-lengths[lo])/(lengths[hi]-lengths[lo]||1),a=points[lo],b=points[hi]
    return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k,t:(lo+k)/samples}
  }
  return {length,at,distance:(t:number)=>{const q=Math.max(0,Math.min(samples,t*samples)),i=Math.min(samples-1,Math.floor(q));return lengths[i]+(lengths[i+1]-lengths[i])*(q-i)}}
}
