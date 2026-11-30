import * as THREE from 'three';
import { FlowSimulation } from './flow-simulation.js';
import { ContourGlow } from './contour-glow.js?v=rim-3';
import { inspections,makeDrumRings,soundDrum,zunRimSwitch } from './artifact-interactions.js?v=zun-1';

const artworks = [
  ['20261127135721_a44cc13c','崇阳铜鼓','铜鼓'],
  ['20261128122118_635c57bc','石家河玉人像','玉人像'],
  ['20261128135251_51df45b1','元青花四爱图梅瓶','四爱梅瓶'],
  ['20261128140613_d5b68fdb','虎座鸟架鼓','鸟架鼓'],
  ['20261128180131_f7c35026','曾侯乙尊盘','尊盘'],
];

const stage=document.querySelector('#stage');
const artifactTitle=document.querySelector('#artifact-title');
const canvas=document.querySelector('#canvas');
const status=document.querySelector('#status');
const retry=document.querySelector('#retry');
const scatterButton=document.querySelector('#scatter');
const pauseButton=document.querySelector('#pause');
const modelNav=document.querySelector('#models');
const indicator=document.querySelector('#approach-indicator');
const hint=document.querySelector('#interaction-hint');
const soundButton=document.querySelector('#drum-sound');
const stops=document.querySelector('#inspection-stops');
const sourceButton=document.querySelector('#source-button');
const sourceDialog=document.querySelector('#source-dialog');
const guide=document.querySelector('#gesture-guide');
const guideMouse=document.querySelector('#gesture-mouse');
const guideTouch=document.querySelector('#gesture-touch');
const gestures=[
  ['hold','在鼓面前停留','轻点鼓面'],
  ['sweep','沿面部左右移','沿面部左右拖'],
  ['sweep','沿瓶身左右移','沿瓶身左右拖'],
  ['rise','从虎座向上移','从虎座向上拖'],
  ['rise','从盘沿移向尊口','从盘沿向上拖'],
];
const scatteredGesture=['sweep','靠近散开的粒子','沿粒子轻轻拖动'];
const quiet=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=matchMedia('(max-width: 680px)');
const camera=new THREE.OrthographicCamera(-1,1,1,-1,0.1,28);
camera.position.z=10;

const scene=new THREE.Scene();
const pivot=new THREE.Group();
scene.add(pivot);
const state={id:-1,wanted:0,ready:false,error:null,frame:0,amount:0,from:0,target:0,travel:1,
  time:0,paused:quiet.matches,yaw:-0.27,pitch:0.13,zoom:1,orbit:0,orbitTime:0,
  focus:null,detail:0,ripple:-1,strikes:0,approach:0};
const pointer={inside:false,x:0,y:0,px:0,py:0,holdX:0,holdY:0,since:0,latched:false,kind:'mouse'};
const inversePivot=new THREE.Matrix4();
const probe=new THREE.Vector3();
const paddedBounds=new THREE.Box3();
const raycaster=new THREE.Raycaster();
const pointerNdc=new THREE.Vector2();
let renderer, contourGlow, asset, request, frameId=0, previous=null, drag, audio, audioEnabled=false, lastDraw=null;

const shaders={
  vertexShader:`
    attribute vec2 flowUv;
    attribute float particleSeed;
    attribute vec3 surfaceNormal;
    uniform sampler2D sampleState;
    uniform float spread;
    uniform float time;
    uniform float pointSize;
    uniform float stageAspect;
    uniform bool gpuFlow;
    uniform int artifact;
    uniform vec3 modelMinimum, modelSpan;
    uniform vec2 hand;
    uniform float proximity, inspection, detail, inspectionYaw, rippleAge, poseTime;
    varying vec3 vColor;
    varying float vOpacity;

    vec3 fallbackFlow(vec3 p, float seed, float clock) {
      float layer = .7+2.0*fract(seed*17.617);
      float angle = seed*137.42+atan(p.z,p.x)+clock*(.22+seed*.72);
      float lift = sin(angle*.91+p.y*.67);
      return vec3(cos(angle)*layer, clamp(p.y*.7+lift*.52,-2.3,2.3), sin(angle)*layer*.73);
    }

    float band(float distance, float width) {
      return 1.0 - smoothstep(0.0,width,abs(distance));
    }

    float artifactResponse(vec3 n) {
      if (artifact == 0) {
        float y = (n.y-.48)*2.5;
        float z = (n.z-.5)*1.72;
        float face = smoothstep(.73,.91,n.x);
        float age = rippleAge/1.3;
        return band(length(vec2(y,z))-age*1.4,.31)*face*(1.0-smoothstep(.67,1.0,age))
          *smoothstep(-.03,.1,age);
      }
      if (artifact == 1) {
        vec3 light = normalize(vec3((inspection-.5)*2.3,.20,.23));
        float facet = max(dot(surfaceNormal,light),0.0);
        float scan = band(n.x-inspection+(n.y-.5)*.20,.41);
        float relief = smoothstep(.18,.31,n.y)*(1.0-smoothstep(.73,.88,n.y));
        return smoothstep(.43,.76,n.z)*relief*scan*(.20+.80*facet)*detail;
      }
      if (artifact == 2) {
        vec2 radial = (n.xz-.5)*modelSpan.xz;
        float angle = atan(radial.y,radial.x);
        float towardViewer = pow(max(cos(angle-inspectionYaw),0.0),5.0);
        float belly = smoothstep(.28,.38,n.y)*(1.0-smoothstep(.71,.78,n.y));
        float cobalt = smoothstep(.035,.26,color.b-color.r);
        return towardViewer*belly*(.16+.84*cobalt)*detail;
      }
      if (artifact == 4) {
        vec2 radial = (n.xz-.5)*modelSpan.xz/max(modelSpan.x,modelSpan.z);
        float radius = length(radial);
        float tray = band(n.y-.48,.115)*smoothstep(.32,.415,radius);
        float zun = smoothstep(.84,.94,n.y)*smoothstep(.12,.205,radius);
        float upper = smoothstep(${zunRimSwitch}-.08,${zunRimSwitch}+.08,inspection);
        float lightAngle = inspectionYaw+hand.x*1.9*proximity;
        float arc = .58+.42*max(cos(atan(radial.y,radial.x)-lightAngle),0.0);
        return mix(tray,zun,upper)*arc*detail;
      }
      float center = inspection < .33 ? .22 : (inspection < .58 ? .45 : .72);
      float region = band(n.y-center,.20);
      float central = 1.0-smoothstep(.22,.47,abs(n.x-.5));
      if(center>.6) region *= .15+.85*central;
      return region*detail;
    }

    void main() {
      vec3 p = position;
      if (spread>0.0) {
        vec3 dispersed = gpuFlow ? texture2D(sampleState,flowUv).xyz : fallbackFlow(position,particleSeed,time);
        float wide = smoothstep(.75,1.65,stageAspect);
        float filament = sin(dispersed.x*1.35+dispersed.z*.7+time*.38+particleSeed*4.8);
        dispersed.y = mix(dispersed.y,dispersed.y*.61 + filament*.58,wide);
        dispersed.x *= 1.0 + wide*.71;
        p = mix(position,dispersed,spread);
      }
      float response = 0.0;
      if (rippleAge>=0.0 || detail>.002) {
        response = artifactResponse((position-modelMinimum)/modelSpan) * (1.0-spread);
        p += surfaceNormal * response * (artifact==0 ? .105 : artifact==4 ? .015 : .028);
      }
      vec4 clip = projectionMatrix * modelViewMatrix * vec4(p,1.0);
      float touch = 0.0;
      if (proximity>.002) {
        vec2 screen = clip.xy/clip.w;
        float distanceToHand = length((screen-hand)*vec2(stageAspect,1.0));
        touch = proximity*(1.0-smoothstep(.025,.29,distanceToHand));
        if (touch>0.0) {
          float grain = .7+.3*sin(particleSeed*45.0+poseTime*7.0);
          clip += projectionMatrix * modelViewMatrix * vec4(surfaceNormal * touch * grain * .105,0.0);
        }
      }
      clip.z -= 0.00031 * clip.w;
      gl_Position = clip;
      gl_PointSize = pointSize * mix(1.0,.67+particleSeed*.23,spread) * (1.0+.28*touch+.14*response);
      vec3 rimLight = artifact==4 ? vec3(.058,.040,.023)*response : vec3(0.0);
      vColor = min(color * (1.0 + response*.67+touch*.24) + vec3(.042,.044,.09)*touch + rimLight,vec3(1.0));
      vOpacity = mix(1.0,.42+.52*particleSeed,spread);
    }`,
  fragmentShader:`
    varying vec3 vColor;
    varying float vOpacity;
    void main() {
      float distance = length(gl_PointCoord-vec2(.5));
      if (distance>.5) discard;
      float coverage=1.0-smoothstep(.31,.5,distance);
      gl_FragColor=vec4(vColor,coverage*vOpacity);
      #include <colorspace_fragment>
    }`,
};

function createCloud(source, data, meta, index) {
  const count=Math.min(meta.count,mobile.matches ? 135000 : 320000);
  const buffer=new Float32Array(data.subarray(0,count*meta.stride));
  const bounds=new THREE.Box3(...meta.modelBounds.map(v=>new THREE.Vector3(...v)));
  const center=bounds.getCenter(new THREE.Vector3());
  const span=bounds.getSize(new THREE.Vector3());
  const scale=3.0/Math.max(span.x,span.y,span.z);
  for(let i=0;i<buffer.length;i+=meta.stride) {
    buffer[i]=(buffer[i]-center.x)*scale;
    buffer[i+1]=(buffer[i+1]-center.y)*scale;
    buffer[i+2]=(buffer[i+2]-center.z)*scale;
  }
  const flow=new FlowSimulation(renderer,buffer,count,meta.stride);
  const uv=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    uv[i*2]=(i%flow.size+.5)/flow.size;
    uv[i*2+1]=(Math.floor(i/flow.size)+.5)/flow.size;
  }
  const interleaved=new THREE.InterleavedBuffer(buffer,meta.stride);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(interleaved,3,0));
  geometry.setAttribute('surfaceNormal',new THREE.InterleavedBufferAttribute(interleaved,3,3));
  geometry.setAttribute('color',new THREE.InterleavedBufferAttribute(interleaved,3,6));
  geometry.setAttribute('particleSeed',new THREE.InterleavedBufferAttribute(interleaved,1,9));
  geometry.setAttribute('flowUv',new THREE.BufferAttribute(uv,2));
  span.multiplyScalar(scale);
  const halfSpan=span.clone().multiplyScalar(.5);
  const modelBounds=new THREE.Box3(halfSpan.clone().negate(),halfSpan);
  const material=new THREE.ShaderMaterial({
    ...shaders, transparent:true, vertexColors:true, toneMapped:false,
    uniforms:{
      sampleState:{value:flow.current}, spread:{value:0}, time:{value:0},
      pointSize:{value:2.1}, stageAspect:{value:1}, gpuFlow:{value:flow.supported},
      artifact:{value:index},modelMinimum:{value:modelBounds.min},modelSpan:{value:span},
      hand:{value:new THREE.Vector2()},proximity:{value:0},inspection:{value:.5},detail:{value:0},
      inspectionYaw:{value:0},rippleAge:{value:-1},poseTime:{value:0},
    },
  });
  const points=new THREE.Points(geometry,material);
  points.frustumCulled=false;
  const depthOnly=new THREE.MeshDepthMaterial({colorWrite:false,side:THREE.FrontSide});
  const sourceGeometries=new Set();
  const sourceMaterials=new Set(), sourceTextures=new Set();
  source.traverse(node=>{
    if(!node.isMesh) return;
    sourceGeometries.add(node.geometry);
    for(const original of [].concat(node.material)) {
      sourceMaterials.add(original);
      for(const value of Object.values(original)) if(value?.isTexture) sourceTextures.add(value);
    }
    node.material=depthOnly;
  });
  sourceMaterials.forEach(value=>value.dispose());
  sourceTextures.forEach(value=>{value.dispose();value.source.data?.close?.();});
  const depth=new THREE.Group();
  const origin=new THREE.Group();
  depth.scale.setScalar(scale);
  origin.position.copy(center).negate();
  origin.add(source);
  depth.add(origin);

  const group=new THREE.Group();
  group.add(depth,points);
  const rings=index===0 ? makeDrumRings(modelBounds,span) : null;
  if(rings) group.add(rings.group);
  return {group,depth,flow,material,modelBounds,rings,diameter:span.length(),count,dispose(){
    group.removeFromParent();
    flow.dispose();
    geometry.dispose();
    material.dispose();
    depthOnly.dispose();
    rings?.dispose();
    sourceGeometries.forEach(value=>value.dispose());
  }};
}

async function fetchFile(url, kind, signal) {
  const result=await fetch(url,{signal});
  if (!result.ok) throw Error('无法读取 '+url);
  return result[kind]();
}

async function downloadPart(url,signal) {
  for(let attempt=0;attempt<4;attempt++) {
    if(signal.aborted) throw signal.reason;
    const transfer=new AbortController();
    const cancel=()=>transfer.abort(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
    const timeout=setTimeout(()=>transfer.abort(),15000+5000*attempt);
    try {
      const response=await fetch(url,{signal:transfer.signal,cache:attempt===0?'default':'reload'});
      if(!response.ok) throw Error('无法读取 '+url);
      return await response.arrayBuffer();
    } catch(error) {
      if(signal.aborted || attempt===3) throw error;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort',cancel);
    }
  }
}

async function loadModelParts(base,count,signal,onPart) {
  const chunks=new Array(count);
  let next=0;
  const collect=async()=>{
    while(next<count) {
      const index=next++;
      const suffix=String(index).padStart(2,'0');
      chunks[index]=await downloadPart(base+'.'+suffix+'.part',signal);
      onPart();
    }
  };
  await Promise.all(Array.from({length:Math.min(4,count)},collect));
  const stream=new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

function depthMesh(buffer) {
  const [vertexCount,indexCount]=new Uint32Array(buffer,0,2);
  const vertices=new Float32Array(buffer,8,vertexCount*3);
  const indices=new Uint32Array(buffer,8+vertices.byteLength,indexCount);
  let index=0;
  for(let i=0;i<indices.length;i++) {
    index=(index+indices[i])>>>0;
    indices[i]=index;
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));
  geometry.setIndex(new THREE.BufferAttribute(indices,1));
  return new THREE.Mesh(geometry);
}

async function openModel(index) {
  if(!renderer || !artworks[index]) return;
  request?.abort();
  const current=new AbortController();
  request=current;
  state.wanted=index;
  state.ready=false;
  state.error=null;
  pointer.inside=false;
  pointer.latched=false;
  indicator.hidden=true;
  hint.hidden=true;
  guide.hidden=true;
  stops.replaceChildren();
  sourceButton.hidden=true;
  soundButton.hidden=true;
  status.textContent='正在载入微尘…';
  retry.hidden=true;
  updateControls();
  for(const button of modelNav.children) button.setAttribute('aria-pressed',String(Number(button.dataset.index)===index));
  const [id,name]=artworks[index];
  artifactTitle.textContent=name;
  try {
    const meta=await fetchFile('./models/'+id+'.json','json',current.signal);
    let loaded=0;
    const total=meta.depthParts+meta.pointParts;
    const onPart=()=>{
      if(!current.signal.aborted) status.textContent='正在载入微尘… '+Math.round(100*++loaded/total)+'%';
    };
    const [mesh,points]=await Promise.all([
      loadModelParts('./models/'+id+'.depth',meta.depthParts,current.signal,onPart),
      loadModelParts('./models/'+id+'.points',meta.pointParts,current.signal,onPart),
    ]);
    const data=new Float32Array(points);
    if(meta.stride!==11 || data.length!==meta.count*meta.stride) throw Error('粒子数据不完整');
    if(current.signal.aborted) return;
    const next=createCloud(depthMesh(mesh),data,meta,index);
    if (current.signal.aborted) { next.dispose(); return; }
    asset?.dispose();
    asset=next;
    pivot.add(asset.group);
    contourGlow.setModel(asset.depth,index);
    Object.assign(state,{id:index,ready:true,amount:0,from:0,target:0,travel:1,time:0,
      paused:quiet.matches,yaw:index===0 ? -.60 : -.27,pitch:index===4 ? .29 : .13,zoom:1,orbit:0,orbitTime:0,
      focus:null,detail:0,ripple:-1,strikes:0,approach:0});
    document.title=name+' · 微尘入楚';
    status.textContent='';
    previous=null;
    lastDraw=null;
    configureInteraction();
    updateControls();
    schedule();
  } catch(error) {
    if(current.signal.aborted) return;
    current.abort();
    state.error=String(error);
    status.textContent='文物载入失败，请重试。';
    retry.hidden=false;
    console.error(error);
  }
}

function updateControls() {
  scatterButton.disabled=!state.ready;
  scatterButton.textContent=state.target===1 ? '聚合' : '散开';
  pauseButton.hidden=!state.ready || (state.target===0 && state.amount===0);
  pauseButton.textContent=state.paused ? '继续流动' : '暂停流动';
  for(const button of stops.children) button.disabled=!state.ready || state.target===1 || state.amount>.05;
}

function setHint(message) {
  if(hint.textContent!==message) hint.textContent=message;
  hint.hidden=false;
}

function demonstrateGesture([motion,mouse,touch]) {
  guide.dataset.motion=motion;
  guideMouse.textContent=mouse;
  guideTouch.textContent=touch;
  guide.hidden=false;
  for(const animation of guide.getAnimations({subtree:true})) {
    animation.currentTime=0;
    animation.play();
  }
}

function showFocus(value) {
  state.focus=THREE.MathUtils.clamp(value,0,1);
  const spec=inspections[state.id];
  if(spec) setHint(spec.finding(state.focus));
}

function strike() {
  state.ripple=.035;
  state.strikes++;
  setHint('鼓面从中心向外振动，波纹随余响散开。');
  if(audioEnabled && audio) soundDrum(audio);
  schedule();
}

function configureInteraction() {
  const spec=inspections[state.id];
  demonstrateGesture(gestures[state.id]);
  soundButton.hidden=state.id!==0 || !(window.AudioContext || window.webkitAudioContext);
  sourceButton.hidden=!spec;
  const actions=spec?.stops ?? [['敲一下',null]];
  stops.replaceChildren(...actions.map(([label,value])=>{
    const button=document.createElement('button');
    button.textContent=label;
    button.addEventListener('click',()=>{
      if(!state.ready || state.amount>.05) return;
      if(state.id===0) { strike(); return; }
      if(state.id===2) state.yaw-=Math.PI/2;
      showFocus(value ?? ((state.focus ?? 0)+.25)%1);
      if(state.id===1 || state.id===3) { state.yaw=0; state.pitch=.03; }
      if(state.id===4) state.pitch=value<zunRimSwitch ? .46 : .55;
      schedule();
    });
    return button;
  }));
}

function openSource() {
  const spec=inspections[state.id];
  if(!spec) return;
  const choices=document.querySelector('#source-choices');
  const photo=document.querySelector('#source-photo');
  const select=index=>{
    const [label,path,caption]=spec.photos[index];
    document.querySelector('#source-title').textContent=label;
    document.querySelector('#source-caption').textContent=caption;
    photo.alt=label;
    photo.src='./photos/'+path.split('/').map(encodeURIComponent).join('/');
    [...choices.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
  };
  choices.replaceChildren(...(spec.photos.length>1 ? spec.photos.map(([label],index)=>{
    const button=document.createElement('button');
    button.textContent=label;
    button.addEventListener('click',()=>select(index));
    return button;
  }) : []));
  document.querySelector('#source-link').href=spec.source;
  const rimPhoto=state.id===4 && state.focus!==null;
  select(rimPhoto ? (state.focus<zunRimSwitch ? 1 : 2) : 0);
  clearPointer();
  sourceDialog.showModal();
}

async function toggleSound() {
  if(!state.ready || state.id!==0) return;
  if(audioEnabled) {
    audioEnabled=false;
    audio.master.gain.setTargetAtTime(0,audio.context.currentTime,.015);
  } else {
    const Context=window.AudioContext || window.webkitAudioContext;
    try {
      if(!audio) {
        const context=new Context();
        const master=context.createGain();
        master.gain.value=0;
        master.connect(context.destination);
        audio={context,master};
      }
      await audio.context.resume();
      if(!state.ready || state.id!==0) return;
      audioEnabled=true;
      audio.master.gain.setTargetAtTime(.68,audio.context.currentTime,.015);
      if(state.amount<.05) strike();
    } catch {
      setHint('浏览器暂未启用声音。仍可观察鼓面的波纹。');
    }
  }
  soundButton.textContent=audioEnabled ? '关闭鼓声' : '开启鼓声';
  soundButton.setAttribute('aria-pressed',String(audioEnabled));
}
function chooseSpread(target) {
  if(!state.ready) return;
  state.from=state.amount;
  state.target=target;
  state.travel=quiet.matches ? 1 : 0;
  state.paused=quiet.matches;
  if(state.from===0 && target===1) { asset.flow.reset(); state.time=0; }
  if(target===1) { state.focus=null; state.ripple=-1; }
  hint.hidden=true;
  demonstrateGesture(target===1 ? scatteredGesture : gestures[state.id]);
  if(state.travel===1) state.amount=target;
  previous=null;
  updateControls();
  schedule();
}

function trackPointer(event) {
  const rect=canvas.getBoundingClientRect();
  if(!rect.width || !rect.height) return;
  pointer.px=event.clientX-rect.left;
  pointer.py=event.clientY-rect.top;
  pointer.x=2*pointer.px/rect.width-1;
  pointer.y=1-2*pointer.py/rect.height;
  pointer.inside=pointer.px>=0 && pointer.px<=rect.width && pointer.py>=0 && pointer.py<=rect.height;
  pointer.kind=event.pointerType;
  if(!pointer.since || Math.hypot(pointer.px-pointer.holdX,pointer.py-pointer.holdY)>19) {
    pointer.holdX=pointer.px;
    pointer.holdY=pointer.py;
    pointer.since=performance.now();
  }
  schedule();
}

function clearPointer() {
  pointer.inside=false;
  pointer.latched=false;
  pointer.since=0;
  schedule();
}

function hitArtifact(padding) {
  pointerNdc.set(pointer.x,pointer.y);
  pivot.updateMatrixWorld(true);
  raycaster.setFromCamera(pointerNdc,camera);
  inversePivot.copy(pivot.matrixWorld).invert();
  raycaster.ray.applyMatrix4(inversePivot);
  paddedBounds.copy(asset.modelBounds).expandByScalar(padding);
  return raycaster.ray.intersectBox(paddedBounds,probe);
}

function applyPointerDetail() {
  if(state.id===1) {
    showFocus(.5+probe.x/asset.modelBounds.getSize(modelSize).x);
  } else if(state.id===2) {
    showFocus(.5);
  } else if(state.id===3 || state.id===4) {
    showFocus(.5+probe.y/asset.modelBounds.getSize(modelSize).y);
  }
}

const modelSize=new THREE.Vector3();
function updateApproach(now,elapsed) {
  const near=pointer.inside && state.ready && !sourceDialog.open;
  const assembled=state.amount<.07 && state.target===0;
  const hit=near && (!assembled || hitArtifact(.29));
  const surface=hit && assembled && hitArtifact(0);
  const strength=surface ? 1 : hit ? .58 : 0;
  state.approach=quiet.matches ? strength : THREE.MathUtils.damp(state.approach,strength,13,elapsed);
  if(!hit) pointer.latched=false;
  if(surface && !drag) {
    if(state.id!==0) {
      applyPointerDetail();
    } else if(pointer.kind!=='touch' && !pointer.latched && now-pointer.since>=430 && state.ripple<0) {
      pointer.latched=true;
      strike();
    }
  }
  indicator.hidden=state.approach<.025;
  if(!indicator.hidden) {
    indicator.style.opacity=String(.56*state.approach);
    const scale=THREE.MathUtils.lerp(1.55,.68,state.approach);
    indicator.style.transform=`translate(${pointer.px-14}px,${pointer.py-14}px) scale(${scale})`;
  }
  return Math.abs(state.approach-strength)>.015;
}

function schedule() {
  if(frameId || !renderer || document.hidden) return;
  frameId=requestAnimationFrame(draw);
}
function draw(now) {
  frameId=0;
  if(!asset || document.hidden) return;
  const moving=state.ready && !state.paused && (state.target===1 || state.travel<1);
  const elapsed=moving && previous!==null ? Math.min((now-previous)/1000,0.06) : 0;
  previous=moving ? now : null;
  const poseElapsed=lastDraw===null ? 1/60 : Math.min((now-lastDraw)/1000,.05);
  lastDraw=now;
  const idle=state.ready && !quiet.matches && !state.paused && !pointer.inside && !drag
    && state.target===0 && state.amount<.01 && state.focus===null && state.ripple<0 && !sourceDialog.open;
  if(idle) state.orbitTime+=poseElapsed;
  state.orbit=quiet.matches ? 0 : THREE.MathUtils.damp(state.orbit,idle ? Math.sin(state.orbitTime*.87)*.25 : 0,5,poseElapsed);
  if(state.ripple>=0) {
    state.ripple+=poseElapsed;
    if(state.ripple>1.46) state.ripple=-1;
  }
  if(state.travel<1 && elapsed>0) {
    const seconds=state.target===1 ? 1.65 : 1.45;
    state.travel=Math.min(1,state.travel+elapsed/seconds);
    const smooth=THREE.MathUtils.smootherstep(state.travel,0,1);
    state.amount=THREE.MathUtils.lerp(state.from,state.target,smooth);
    if(state.travel===1) updateControls();
  }
  if(moving && state.amount>0 && elapsed>0) {
    state.time+=elapsed;
    asset.flow.step(elapsed,state.time,0.72);
  }

  const width=stage.clientWidth,height=stage.clientHeight;
  if(!width||!height) return;
  const ratio=Math.min(devicePixelRatio||1,1.65);
  if(renderer.getPixelRatio()!==ratio) renderer.setPixelRatio(ratio);
  const dimensions=renderer.getSize(new THREE.Vector2());
  if(dimensions.x!==width||dimensions.y!==height) renderer.setSize(width,height,false);
  const aspect=width/height;
  const bound=Math.max(2.0,asset.diameter*.55/Math.min(1,aspect));
  const vertical=THREE.MathUtils.lerp(bound,3.32/Math.min(1,aspect),state.amount)/state.zoom;
  camera.left=-aspect*vertical; camera.right=aspect*vertical;
  camera.top=vertical; camera.bottom=-vertical;
  camera.updateProjectionMatrix();
  pivot.rotation.set(state.pitch,state.yaw+state.orbit,0,'XYZ');
  const approaching=updateApproach(now,poseElapsed);
  const detailTarget=state.focus===null ? 0 : 1;
  state.detail=quiet.matches ? detailTarget : THREE.MathUtils.damp(state.detail,detailTarget,10,poseElapsed);
  asset.depth.visible=state.amount<0.06;
  const uniforms=asset.material.uniforms;
  uniforms.sampleState.value=asset.flow.current;
  uniforms.spread.value=state.amount;
  uniforms.time.value=state.time;
  uniforms.stageAspect.value=aspect;
  uniforms.pointSize.value=(mobile.matches ? 1.75 : 2.1)*ratio;
  uniforms.hand.value.set(pointer.x,pointer.y);
  uniforms.proximity.value=state.approach;
  uniforms.inspection.value=state.focus ?? .5;
  uniforms.inspectionYaw.value=Math.PI/2+state.yaw+state.orbit;
  uniforms.detail.value=state.detail;
  uniforms.poseTime.value=quiet.matches ? 0 : now/1000;
  uniforms.rippleAge.value=state.ripple;
  asset.rings?.update(state.ripple,state.ready && state.ripple>=0 && state.amount<.07);
  contourGlow.render(renderer,scene,camera,pivot.rotation,width,height,state.amount,uniforms.poseTime.value);
  state.frame++;
  const settling=approaching || Math.abs(detailTarget-state.detail)>.015 || (!idle && Math.abs(state.orbit)>.01);
  const waitingForDrum=pointer.inside && state.id===0 && state.approach>.65 && !pointer.latched && pointer.kind!=='touch' && state.target===0;
  if(moving || idle || state.ripple>=0 || settling || waitingForDrum || (pointer.inside && !quiet.matches && !state.paused)) schedule();
}

try {
  renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000,0);
  contourGlow=new ContourGlow();
} catch(error) {
  state.error=String(error);
  status.textContent='当前浏览器无法启动 WebGL。';
}
for(const [index,[,name,label]] of artworks.entries()){
  const button=document.createElement('button');
  button.dataset.index=index;
  button.textContent=label;
  button.setAttribute('aria-label',name);
  button.addEventListener('click',()=>openModel(index));
  modelNav.append(button);
}
scatterButton.addEventListener('click',()=>chooseSpread(state.target===1 ? 0 : 1));
pauseButton.addEventListener('click',()=>{
  state.paused=!state.paused;
  previous=null;
  updateControls();
  schedule();
});
retry.addEventListener('click',()=>openModel(state.wanted));
sourceButton.addEventListener('click',openSource);
soundButton.addEventListener('click',toggleSound);
sourceDialog.addEventListener('close',schedule);
quiet.addEventListener('change',event=>{
  previous=null;
  if(event.matches) {
    state.paused=true;
    state.orbit=0;
    state.amount=state.target;
    state.travel=1;
  } else {
    state.paused=false;
  }
  updateControls();
  schedule();
});
new ResizeObserver(schedule).observe(stage);
document.addEventListener('visibilitychange',()=>{
  previous=null;
  lastDraw=null;
  if(document.hidden && frameId) { cancelAnimationFrame(frameId); frameId=0; }
  if(!document.hidden) schedule();
});

function rotate(dx,dy) {
  state.yaw+=dx;
  state.pitch=THREE.MathUtils.clamp(state.pitch+dy,-Math.PI/2,Math.PI/2);
  schedule();
}
canvas.addEventListener('pointerdown',event=>{
  if(!event.isPrimary || event.button!==0) return;
  trackPointer(event);
  drag={x:event.clientX,y:event.clientY,travel:0,inspect:state.ready && state.target===0 && state.id!==0 && !!hitArtifact(.28)};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove',event=>{
  if(!event.isPrimary) return;
  const dx=event.clientX-(drag?.x ?? (canvas.getBoundingClientRect().left+pointer.px));
  const wasInside=pointer.inside;
  const dy=drag ? event.clientY-drag.y : 0;
  trackPointer(event);
  if(!state.ready) return;
  if(drag) {
    drag.travel+=Math.hypot(dx,dy);
    drag.x=event.clientX;
    drag.y=event.clientY;
    if(!drag.inspect && drag.travel>4) rotate(dx*.007,dy*.007);
  }
  if(state.target!==0 || state.id===0 || (!wasInside && !drag) || !hitArtifact(.28)) return;
  if(state.id===2 && (!drag || drag.inspect)) {
    state.yaw-=dx*.014;
    showFocus(.5);
  } else if(!drag || drag.inspect) {
    applyPointerDetail();
  }
});
canvas.addEventListener('pointerup',event=>{
  if(!event.isPrimary) return;
  const click=drag && drag.travel<=8;
  drag=null;
  trackPointer(event);
  if(click && state.ready && state.target===0 && hitArtifact(.18)) {
    if(state.id===0) { pointer.latched=true; strike(); }
    else applyPointerDetail();
  }
  if(event.pointerType==='touch') clearPointer();
});
canvas.addEventListener('pointerleave',clearPointer);
for(const kind of ['pointercancel','lostpointercapture']) canvas.addEventListener(kind,()=>{
  if(drag?.travel) clearPointer();
  drag=null;
});
canvas.addEventListener('wheel',event=>{
  event.preventDefault();
  state.zoom=THREE.MathUtils.clamp(state.zoom*Math.exp(-event.deltaY*.001),.7,2.4);
  schedule();
},{passive:false});
canvas.addEventListener('keydown',event=>{
  if((event.key==='Enter' || event.key===' ') && state.ready && state.target===0) {
    event.preventDefault();
    if(state.id===0) strike();
    else stops.querySelector('button')?.click();
    return;
  }
  const deltas={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]};
  if(!deltas[event.key]) return;
  event.preventDefault();
  rotate(...deltas[event.key]);
});

window.particlePreview={snapshot:()=>({...state,count:asset?.count,flow:asset?.flow.supported?'gpu':'fallback',
  soundRings:asset?.rings?.visibleCount() ?? 0,audioEnabled})};
const requested=Number(new URLSearchParams(location.search).get('model')||1)-1;
openModel(artworks[requested] ? requested : 0);
