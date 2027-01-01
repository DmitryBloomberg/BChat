import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

// Концы лучей логотипа: x, y, радиус (в пикселях logo.png)
const RAYS = [[505,170,50],[781,170,50],[976,297,48],[1095,546,44],[1058,750,42],[962,930,35],
  [830,1022,43],[573,1050,50],[372,950,42],[253,802,42],[200,564,48],[313,297,50]];

// Плавный выход с лёгким перелётом
// claude: звезда, qwen: гироскоп из колец, deepseek: двойная спираль
const TINT = { claude: 0xd8d8d8, qwen: 0xc4b5fd, deepseek: 0x8be4ff };

function buildRings(star, material) {
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.85), material);
  star.add(core);
  const parts = [1.3, 1.75, 2.2].map((radius) => {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.1, 20, 96), material);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 24), material);
    bead.position.x = radius;
    ring.add(bead);
    group.add(ring);
    star.add(group);
    return group;
  });
  return { core, parts };
}

function buildHelix(star, material) {
  const core = new THREE.Group(); // у спирали нет ядра
  const ball = new THREE.SphereGeometry(0.19, 24, 24);
  const bar = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 12);
  const parts = Array.from({ length: 15 }, (_, i) => {
    const group = new THREE.Group();
    const rung = new THREE.Group();
    rung.position.y = (i - 7) * 0.32;
    const line = new THREE.Mesh(bar, material);
    line.rotation.z = Math.PI / 2;
    rung.add(line);
    [-1.1, 1.1].forEach((x) => {
      const end = new THREE.Mesh(ball, material);
      end.position.x = x;
      rung.add(end);
    });
    group.add(rung);
    star.add(group);
    return group;
  });
  return { core, parts };
}

const backOut = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;

export default function Star3D({ strength = 0, variant = "claude" }) {
  const box = useRef(null);
  const level = useRef(strength);
  level.current = strength;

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
    const orbit = new THREE.PointLight(0xd4ff4f, 30);
    scene.add(sun, rim, orbit);

    const white = new THREE.MeshPhysicalMaterial({ color: TINT[variant] ?? TINT.claude, roughness: 0.18, metalness: 0.7, clearcoat: 1 });
    const star = new THREE.Group();
    const buildStar = () => {
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.66, 48, 48), white);
      star.add(core);
      // Каждый луч в своей группе, чтобы вырастать из центра
      const rays = RAYS.map(([x, y, r], i) => {
        const end = new THREE.Vector3((x - 645) / 200, (590 - y) / 200, i % 2 ? 0.3 : -0.3);
        const radius = r / 200;
        const group = new THREE.Group();
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(radius, 0.11, end.length(), 32, 1, true), white);
        beam.position.copy(end).multiplyScalar(0.5);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().normalize());
        const tip = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 32), white);
        tip.position.copy(end);
        group.add(beam, tip);
        star.add(group);
        return group;
      });
      return { core, parts: rays };
    };
    const build = { qwen: buildRings, deepseek: buildHelix }[variant] ?? buildStar;
    const { core, parts: rays } = build(star, white);
    scene.add(star);

    // Кубики-спутники
    const glass = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true });
    const cubes = [[-2.7,2,0],[2.8,1.6,-1],[2.4,-2.3,0.5],[-2.6,-1.9,-0.5]].map(([x, y, z]) => {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), glass);
      cube.position.set(x, y, z);
      return cube;
    });

    // Звёздная пыль
    const points = new Float32Array(600).map(() => (Math.random() - 0.5) * 9);
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const dustMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.035, transparent: true, opacity: 0.6 });
    const dust = new THREE.Points(dustGeometry, dustMaterial);

    const mouse = { x: 0, y: 0 };
    let burst = 0;
    const move = (e) => {
      mouse.x = e.clientX / window.innerWidth - 0.5;
      mouse.y = e.clientY / window.innerHeight - 0.5;
    };
    const click = () => { burst = 1; };
    window.addEventListener('pointermove', move);
    renderer.domElement.addEventListener('pointerdown', click);

    // Размер меняем в следующем кадре, чтобы ResizeObserver не зацикливался
    let resizeFrame = 0;
    const resize = () => {
      const size = el.clientWidth;
      renderer.setSize(size, size, false); // false: размер на экране задаёт CSS
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(resize);
    });
    observer.observe(el);

    rim.position.set(-4, -2, 2);
    orbit.position.set(3, -2, 2);

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let start = null;
      let spin = 0;
      renderer.setAnimationLoop((ms) => {
        if (start === null) start = ms;
        const t = (ms - start) / 1000;
        const power = level.current;
        burst *= 0.95;
        spin -= 0.002 + power * 0.002 + burst * 0.12;

        star.rotation.z = variant === "deepseek" ? 0.35 : spin;
        star.rotation.y += (mouse.x * 1.1 + Math.sin(t * 0.6) * 0.25 - star.rotation.y) * 0.05;
        star.rotation.x += (mouse.y * 0.8 - star.rotation.x) * 0.05;
        star.position.y = Math.sin(t * 1.2) * 0.12;
        core.scale.setScalar(1 + Math.sin(t * 3) * 0.05 + burst * 0.25);

        rays.forEach((ray, i) => {
          const grow = backOut(Math.min(Math.max(t * 1.6 - i * 0.12, 0), 1));
          const wave = Math.sin(t * 2.5 - i * 0.52) * 0.06;
          ray.scale.setScalar(Math.max(grow * (1 + wave + burst * 0.18), 0.001));
        });

        if (variant === "qwen") rays.forEach((part, i) => {
          part.children[0].rotation.set(t * (0.9 + i * 0.4), t * (0.6 + i * 0.3), 0);
        });
        if (variant === "deepseek") rays.forEach((part, i) => {
          part.children[0].rotation.y = i * 0.45 - spin * 2;
        });

        cubes.forEach((c, i) => {
          const angle = t * 0.25 + (i * Math.PI) / 2;
          c.position.set(Math.cos(angle) * 3, Math.sin(angle) * 2.5, Math.sin(angle * 2) * 0.8);
          c.rotation.set(t * 0.8 + i, t * 0.6 + i, 0);
          c.scale.setScalar(1 + burst);
        });

        orbit.position.set(Math.cos(t) * 4, Math.sin(t) * 3, 2);
        orbit.intensity = 15 + power * 20;
        dust.rotation.y = t * 0.05;
        dust.rotation.z = t * 0.02;
        renderer.render(scene, camera);
      });
    }

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      cancelAnimationFrame(resizeFrame);
      window.removeEventListener('pointermove', move);
      renderer.domElement.removeEventListener('pointerdown', click);
      scene.traverse((o) => o.geometry && o.geometry.dispose());
      white.dispose();
      glass.dispose();
      dustMaterial.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [variant]);

  return <div className="star3d" ref={box} aria-hidden="true" />;
}