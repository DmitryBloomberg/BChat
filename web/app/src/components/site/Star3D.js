import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

// Концы лучей логотипа: x, y, радиус (в пикселях logo.png)
const RAYS = [[505,170,50],[781,170,50],[976,297,48],[1095,546,44],[1058,750,42],[962,930,35],
  [830,1022,43],[573,1050,50],[372,950,42],[253,802,42],[200,564,48],[313,297,50]];

export default function Star3D() {
  const box = useRef(null);

  useEffect(() => {
    const el = box.current;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { return undefined; } // без WebGL страница работает и без модели
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.z = 10;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x111111, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(3, 4, 5);
    const rim = new THREE.PointLight(0xffffff, 40);
    rim.position.set(-4, -2, 2);
    scene.add(sun, rim);

    const white = new THREE.MeshPhysicalMaterial({ color: 0xd8d8d8, roughness: 0.18, metalness: 0.7, clearcoat: 1 });
    const star = new THREE.Group();
    const add = (geometry, position) => {
      const mesh = new THREE.Mesh(geometry, white);
      if (position) mesh.position.copy(position);
      star.add(mesh);
      return mesh;
    };
    add(new THREE.SphereGeometry(0.66, 48, 48));
    RAYS.forEach(([x, y, r], i) => {
      const end = new THREE.Vector3((x - 645) / 200, (590 - y) / 200, i % 2 ? 0.3 : -0.3);
      const radius = r / 200;
      const ray = add(new THREE.CylinderGeometry(radius, 0.11, end.length(), 32, 1, true),
        end.clone().multiplyScalar(0.5));
      ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().normalize());
      add(new THREE.SphereGeometry(radius, 32, 32), end);
    });
    scene.add(star);

    // Кубики-спутники
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, wireframe: true });
    const cubes = [[-2.7,2,0],[2.8,1.6,-1],[2.4,-2.3,0.5],[-2.6,-1.9,-0.5]].map(([x, y, z]) => {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), glass);
      cube.position.set(x, y, z);
      scene.add(cube);
      return cube;
    });

    const mouse = { x: 0, y: 0 };
    const move = (e) => {
      mouse.x = e.clientX / window.innerWidth - 0.5;
      mouse.y = e.clientY / window.innerHeight - 0.5;
    };
    window.addEventListener('pointermove', move);

    const resize = () => {
      const size = el.clientWidth;
      renderer.setSize(size, size);
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      renderer.setAnimationLoop((ms) => {
        const t = ms / 1000;
        star.rotation.z = -t * 0.12;
        star.rotation.y += (mouse.x * 1.1 + Math.sin(t * 0.6) * 0.25 - star.rotation.y) * 0.05;
        star.rotation.x += (mouse.y * 0.8 - star.rotation.x) * 0.05;
        cubes.forEach((c, i) => {
          c.rotation.set(t * 0.4 + i, t * 0.3 + i, 0);
          c.position.y += Math.sin(t + i * 2) * 0.002;
        });
        renderer.render(scene, camera);
      });
    }

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      window.removeEventListener('pointermove', move);
      scene.traverse((o) => o.geometry && o.geometry.dispose());
      white.dispose();
      glass.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return <div className="star3d" ref={box} aria-hidden="true" />;
}
