import {expect,it} from 'vitest'
import * as T from 'three'
import {perforatedDeck} from './hardware'
import {SCOOP,SATELLITES,satelliteFacet} from './table'
it('捕球井同时贯穿台面与木柜，井下保留真实空腔',()=>{
  for(const depth of [0,.85]){
    const mesh=new T.Mesh(perforatedDeck(12.76,22.18,9.35,depth),new T.MeshBasicMaterial({side:T.DoubleSide}))
    mesh.position.y=depth?-.885:0;mesh.updateMatrixWorld(true)
    const ray=new T.Raycaster(new T.Vector3(SCOOP.x,2,-SCOOP.y),new T.Vector3(0,-1,0))
    expect(ray.intersectObject(mesh)).toHaveLength(0)
    ray.ray.origin.x+=.8;expect(ray.intersectObject(mesh).length).toBeGreaterThan(0)
  }
})
it('双卫星斜面端点仍在原圆足迹内，实体上沿具有固定倾斜法向',()=>{
  for(const p of SATELLITES){
    const f=satelliteFacet(p)
    for(const q of [f.a,f.b])expect(Math.hypot(q.x-p.x,q.y-p.y)).toBeCloseTo(p.r)
    expect(f.nx).toBeGreaterThan(.1);expect(f.ny).toBeGreaterThan(.9)
    expect(f.a.y).not.toBeCloseTo(f.b.y,2)
  }
})
