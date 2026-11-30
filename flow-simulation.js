import * as THREE from 'three';

// Spatially coherent, time-dependent eddies. Seed-dependent speed creates shear;
// midpoint integration transports particles rather than oscillating about anchors.
export const flowFieldGLSL=`
vec3 flowVelocity(vec3 p,float t,float seed){
  vec3 q=p*.85;
  vec3 large=vec3(
    sin(q.z+t*.19)+.72*cos(q.y*1.17-t*.13),
    sin(q.x*1.11-t*.17)+.81*cos(q.z+t*.11),
    sin(q.y*.93+t*.14)+.64*cos(q.x*1.23+t*.16));
  vec3 small=vec3(sin(q.y*2.7+q.z+t*.41),sin(q.z*2.3-q.x-t*.37),cos(q.x*2.9+q.y+t*.29));
  float speed=.38+1.35*seed*seed;
  float surge=.76+.24*sin(t*.73+seed*19.+p.y*.55);
  vec3 v=(large*.52+small*.22)*speed*surge;
  // Gentle confinement, with no teleporting or wraparound at the edge.
  float r=length(p);
  v-=p*(.07+smoothstep(2.8,4.4,r)*.72);
  return v;
}
`;

export class FlowSimulation{
  constructor(renderer,packed,count,stride){
    this.renderer=renderer;this.size=Math.ceil(Math.sqrt(count));this.dt=1/60;
    this.supported=renderer.extensions.has('EXT_color_buffer_float');
    const data=new Float32Array(this.size*this.size*4);
    for(let i=0;i<count;i++){
      const seed=packed[i*stride+9],phase=seed*628.3185;
      const direction=new THREE.Vector3(Math.sin(phase*1.17),Math.cos(phase*.73),Math.sin(phase*1.97)).normalize();
      // Begin close enough to the sculpture to form ribbons instead of a uniform cloud.
      const travel=.25+seed*.85;
      for(let axis=0;axis<3;axis++)data[i*4+axis]=packed[i*stride+axis]+direction.getComponent(axis)*travel;
      data[i*4+3]=seed;
    }
    this.initial=new THREE.DataTexture(data,this.size,this.size,THREE.RGBAFormat,THREE.FloatType);
    this.initial.needsUpdate=true;this.initial.minFilter=this.initial.magFilter=THREE.NearestFilter;
    this.current=this.previous=this.initial;
    if(!this.supported)return;
    const target=()=>new THREE.WebGLRenderTarget(this.size,this.size,{type:THREE.FloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false});
    this.read=target();this.write=target();
    this.scene=new THREE.Scene();this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    this.material=new THREE.ShaderMaterial({
      uniforms:{positions:{value:this.initial},delta:{value:0},time:{value:0}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`uniform sampler2D positions;uniform float delta,time;varying vec2 vUv;${flowFieldGLSL}
      void main(){vec4 state=texture2D(positions,vUv);vec3 p=state.xyz;
        vec3 v=flowVelocity(p,time,state.w);
        vec3 midpoint=p+v*delta*.5;
        p+=flowVelocity(midpoint,time+delta*.5,state.w)*delta;
        gl_FragColor=vec4(p,state.w);}`,
      depthTest:false,depthWrite:false
    });
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);this.scene.add(this.quad);
    this.reset();
  }
  reset(){
    if(!this.supported)return;
    this.material.uniforms.positions.value=this.initial;
    this.material.uniforms.delta.value=0;
    const renderer=this.renderer;
    const old=renderer.getRenderTarget();
    renderer.setRenderTarget(this.read);renderer.render(this.scene,this.camera);
    renderer.setRenderTarget(this.write);renderer.render(this.scene,this.camera);
    renderer.setRenderTarget(old);this.current=this.read.texture;this.previous=this.write.texture;
  }
  step(dt,time,speed){
    if(!this.supported||dt<=0||speed<=0)return;
    this.dt=Math.min(dt,.04)*speed;
    this.material.uniforms.positions.value=this.read.texture;
    this.material.uniforms.delta.value=this.dt;
    this.material.uniforms.time.value=time;
    const old=this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.write);this.renderer.render(this.scene,this.camera);this.renderer.setRenderTarget(old);
    [this.read,this.write]=[this.write,this.read];this.current=this.read.texture;this.previous=this.write.texture;
  }
  dispose(){this.initial.dispose();this.read?.dispose();this.write?.dispose();this.material?.dispose();this.quad?.geometry.dispose();}
}
