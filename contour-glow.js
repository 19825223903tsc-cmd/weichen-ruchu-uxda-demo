import * as THREE from 'three';

const tints = ['#f5d9a6', '#d4f3d2', '#b7d4ff', '#e8ccb2', '#ffe0ac'];

export class ContourGlow {
  constructor() {
    this.mask = new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,samples:4});
    this.maskScene = new THREE.Scene();
    this.maskScene.background = new THREE.Color(0x000000);
    this.maskScene.overrideMaterial = new THREE.MeshBasicMaterial({
      color:0xffffff,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false,
    });
    this.displayScene = new THREE.Scene();
    this.displayCamera = new THREE.Camera();
    this.displayMaterial = new THREE.ShaderMaterial({
      transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
      uniforms:{
        silhouette:{value:this.mask.texture},viewport:{value:new THREE.Vector2()},
        tint:{value:new THREE.Color()},intensity:{value:0},clock:{value:0},
      },
      vertexShader:`
        varying vec2 screenUv;
        void main() {
          screenUv=uv;
          gl_Position=vec4(position.xy,0.0,1.0);
        }`,
      fragmentShader:`
        uniform sampler2D silhouette;
        uniform vec2 viewport;
        uniform vec3 tint;
        uniform float intensity,clock;
        varying vec2 screenUv;

        float noise(vec2 cell) {
          return fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
        }

        float maskAt(vec2 offset) {
          return texture2D(silhouette,screenUv+offset/viewport).r;
        }

        void main() {
          float center=maskAt(vec2(0.0));
          float axis=maskAt(vec2(1.7,0.0))+maskAt(vec2(-1.7,0.0))
            +maskAt(vec2(0.0,1.7))+maskAt(vec2(0.0,-1.7));
          if(center+axis<.005 || center+axis>4.995) discard;

          // Smooth tiny holes and jagged edges before lighting the silhouette.
          float corners=maskAt(vec2(1.7,1.7))+maskAt(vec2(-1.7,1.7))
            +maskAt(vec2(1.7,-1.7))+maskAt(vec2(-1.7,-1.7));
          float coverage=.20*center+.13*axis+.07*corners;
          float contourDistance=abs(coverage-.5);
          float edge=1.0-smoothstep(.08,.28,contourDistance);
          float halo=1.0-smoothstep(.10,.44,contourDistance);

          vec2 tile=screenUv*viewport/8.0;
          vec2 cell=floor(tile);
          float seed=noise(cell);
          vec2 sparkCenter=.38+.24*vec2(noise(cell+17.0),noise(cell+31.0));
          float spark=1.0-smoothstep(.025,.12,length(fract(tile)-sparkCenter));
          float glint=.86+.14*cos(clock*.9+seed*6.28);
          float alpha=intensity*(.36*edge+.12*halo+.17*edge*spark*glint);
          gl_FragColor=vec4(tint,clamp(alpha,0.0,1.0));
          #include <colorspace_fragment>
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.displayMaterial);
    quad.frustumCulled=false;
    this.displayScene.add(quad);
  }

  setModel(depth,index) {
    this.maskScene.clear();
    // The clone keeps the original geometry and model transforms. The mask uses a solid material.
    this.maskAnchor=depth.clone(true);
    this.maskScene.add(this.maskAnchor);
    this.displayMaterial.uniforms.tint.value.set(tints[index]);
    this.lastPose=null;
  }

  render(renderer,scene,camera,pose,width,height,spread,clock) {
    const intensity=1-THREE.MathUtils.smoothstep(spread,.02,.35);
    if(intensity<=0 || !this.maskAnchor) {
      renderer.render(scene,camera);
      return;
    }
    const maskScale=Math.min(.72,950/width,700/height);
    const maskWidth=Math.max(1,Math.round(width*maskScale));
    const maskHeight=Math.max(1,Math.round(height*maskScale));
    if(this.mask.width!==maskWidth || this.mask.height!==maskHeight) {
      this.mask.setSize(maskWidth,maskHeight);
      this.lastPose=null;
    }
    const stamp=[pose.x,pose.y,pose.z,camera.top,camera.right];
    if(!this.lastPose || stamp.some((v,i)=>v!==this.lastPose[i])) {
      this.maskAnchor.rotation.copy(pose);
      renderer.setRenderTarget(this.mask);
      renderer.render(this.maskScene,camera);
      renderer.setRenderTarget(null);
      this.lastPose=stamp;
    }
    renderer.render(scene,camera);
    const uniforms=this.displayMaterial.uniforms;
    uniforms.viewport.value.set(width,height);
    uniforms.intensity.value=intensity;
    uniforms.clock.value=clock;
    const autoClear=renderer.autoClear;
    renderer.autoClear=false;
    renderer.render(this.displayScene,this.displayCamera);
    renderer.autoClear=autoClear;
  }
}
