// The sky: a big inverted sphere painted by a shader with a vertical gradient, from the dark blue at
// the zenith through the pale horizon and on down into the void below. No texture, no reflection, no
// network: one draw call, and the sun's direction puts a soft glow where the light comes from.

import * as THREE from '../vendor/three.module.js';
import { PALETTE } from './config.js';

const VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uBelow;
  uniform vec3 uSun;
  uniform vec3 uSunDirection;
  varying vec3 vDirection;

  void main() {
    vec3 direction = normalize(vDirection);
    float up = clamp(direction.y, -1.0, 1.0);
    vec3 sky = mix(uHorizon, uZenith, pow(clamp(up, 0.0, 1.0), 0.55));
    sky = mix(sky, uBelow, smoothstep(0.0, 0.24, -up));
    float glow = pow(max(dot(direction, normalize(uSunDirection)), 0.0), 42.0);
    sky += uSun * glow * 0.5;
    gl_FragColor = vec4(sky, 1.0);
    #include <colorspace_fragment>
  }
`;

/** A sky sphere around the world, lit from `sunDirection`. */
export function createSky(sunDirection) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(PALETTE.sky.zenith) },
      uHorizon: { value: new THREE.Color(PALETTE.sky.horizon) },
      uBelow: { value: new THREE.Color(PALETTE.sky.below) },
      uSun: { value: new THREE.Color(PALETTE.sun) },
      uSunDirection: { value: sunDirection.clone().normalize() },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), material);
  mesh.name = 'sky';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
