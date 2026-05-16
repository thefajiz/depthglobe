import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface DepthGlobeProps {
  className?: string;
  size?: number;
}

export default function DepthGlobe({ className = '', size = 600 }: DepthGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    globe: THREE.Group;
    particles: THREE.Points;
    isDragging: boolean;
    previousMousePosition: { x: number; y: number };
    targetRotation: { x: number; y: number };
    currentRotation: { x: number; y: number };
    autoRotate: boolean;
    animationId: number;
  } | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth || size;
    const height = container.clientHeight || size;

    // Scene setup
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.z = 4;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 1);
    container.appendChild(renderer.domElement);

    // Globe group
    const globe = new THREE.Group();
    scene.add(globe);

    // Create dark base sphere - rendered first
    const sphereGeometry = new THREE.SphereGeometry(0.98, 64, 64);
    const sphereMaterial = new THREE.MeshBasicMaterial({
      color: 0x080812,
      transparent: true,
      opacity: 0.97,
      depthWrite: true,
    });
    const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
    sphere.renderOrder = 0;
    globe.add(sphere);

    // Create inner glow sphere
    const innerGlowGeometry = new THREE.SphereGeometry(0.99, 64, 64);
    const innerGlowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0x4a4a6e) },
        viewVector: { value: camera.position }
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPositionNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vPositionNormal = normalize((modelViewMatrix * vec4(position, 1.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        varying vec3 vPositionNormal;
        void main() {
          float intensity = pow(0.65 - dot(vNormal, vPositionNormal), 2.0);
          gl_FragColor = vec4(glowColor, intensity * 0.5);
        }
      `,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      transparent: true
    });
    const innerGlow = new THREE.Mesh(innerGlowGeometry, innerGlowMaterial);
    globe.add(innerGlow);

    // Create outer glow
    const outerGlowGeometry = new THREE.SphereGeometry(1.15, 64, 64);
    const outerGlowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0x5a5a7e) },
        viewVector: { value: camera.position }
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPositionNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vPositionNormal = normalize((modelViewMatrix * vec4(position, 1.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        varying vec3 vPositionNormal;
        void main() {
          float intensity = pow(0.4 - dot(vNormal, vPositionNormal), 2.0);
          gl_FragColor = vec4(glowColor, intensity * 0.3);
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true
    });
    const outerGlow = new THREE.Mesh(outerGlowGeometry, outerGlowMaterial);
    globe.add(outerGlow);

    // Generate particles for continents - render on top
    const particles = createContinentParticles();
    particles.renderOrder = 10;
    globe.add(particles);

    // Lighting - stronger for better visibility
    const ambientLight = new THREE.AmbientLight(0x666666, 1);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 2);
    directionalLight.position.set(5, 3, 5);
    scene.add(directionalLight);

    const pointLight = new THREE.PointLight(0xffffff, 1);
    pointLight.position.set(-5, -3, 2);
    scene.add(pointLight);

    const backLight = new THREE.DirectionalLight(0x888899, 0.8);
    backLight.position.set(-3, 0, -5);
    scene.add(backLight);

    // Interaction state
    const state = {
      scene,
      camera,
      renderer,
      globe,
      particles,
      isDragging: false,
      previousMousePosition: { x: 0, y: 0 },
      targetRotation: { x: 0.3, y: 0 },
      currentRotation: { x: 0.3, y: 0 },
      autoRotate: true,
      animationId: 0
    };
    sceneRef.current = state;

    // Event handlers
    const onMouseDown = (e: MouseEvent) => {
      state.isDragging = true;
      state.autoRotate = false;
      state.previousMousePosition = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!state.isDragging) return;

      const deltaX = e.clientX - state.previousMousePosition.x;
      const deltaY = e.clientY - state.previousMousePosition.y;

      state.targetRotation.y += deltaX * 0.005;
      state.targetRotation.x += deltaY * 0.005;

      // Clamp vertical rotation
      state.targetRotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, state.targetRotation.x));

      state.previousMousePosition = { x: e.clientX, y: e.clientY };
    };

    const onMouseUp = () => {
      state.isDragging = false;
      // Resume auto-rotation after a delay
      setTimeout(() => {
        if (!state.isDragging) {
          state.autoRotate = true;
        }
      }, 2000);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        state.isDragging = true;
        state.autoRotate = false;
        state.previousMousePosition = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!state.isDragging || e.touches.length !== 1) return;

      const deltaX = e.touches[0].clientX - state.previousMousePosition.x;
      const deltaY = e.touches[0].clientY - state.previousMousePosition.y;

      state.targetRotation.y += deltaX * 0.005;
      state.targetRotation.x += deltaY * 0.005;

      state.targetRotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, state.targetRotation.x));

      state.previousMousePosition = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY
      };
    };

    const onTouchEnd = () => {
      state.isDragging = false;
      setTimeout(() => {
        if (!state.isDragging) {
          state.autoRotate = true;
        }
      }, 2000);
    };

    // Add event listeners
    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('touchstart', onTouchStart);
    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onTouchEnd);

    // Animation loop
    const animate = () => {
      state.animationId = requestAnimationFrame(animate);

      // Auto rotation
      if (state.autoRotate) {
        state.targetRotation.y += 0.002;
      }

      // Smooth rotation interpolation
      state.currentRotation.x += (state.targetRotation.x - state.currentRotation.x) * 0.05;
      state.currentRotation.y += (state.targetRotation.y - state.currentRotation.y) * 0.05;

      globe.rotation.x = state.currentRotation.x;
      globe.rotation.y = state.currentRotation.y;

      renderer.render(scene, camera);
    };

    animate();

    // Handle resize
    const handleResize = () => {
      const newWidth = container.clientWidth || size;
      const newHeight = container.clientHeight || size;

      camera.aspect = newWidth / newHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(newWidth, newHeight);
    };

    window.addEventListener('resize', handleResize);

    // Cleanup
    return () => {
      cancelAnimationFrame(state.animationId);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('resize', handleResize);

      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [size]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        width: '100%',
        height: '100%',
        cursor: 'grab',
        touchAction: 'none'
      }}
    />
  );
}

// Generate particles based on continent data
function createContinentParticles(): THREE.Points {
  const positions: number[] = [];
  const colors: number[] = [];
  const sizes: number[] = [];

  // World map data - simplified continent outlines
  // Using latitude/longitude to create particles on land masses
  const continentData = generateContinentData();

  const baseRadius = 1.0;
  const particleCount = 80000;

  for (let i = 0; i < particleCount; i++) {
    // Random position on sphere
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;

    // Convert to lat/long
    const lat = 90 - (phi * 180 / Math.PI);
    const lon = (theta * 180 / Math.PI) - 180;

    // Check if point is on land
    const isLand = isPointOnLand(lat, lon, continentData);

    if (isLand) {
      // Add depth variation for land particles
      const depthVariation = Math.random() * 0.15 + 0.02;
      const radius = baseRadius + depthVariation;

      // Convert spherical to cartesian
      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.sin(theta);

      positions.push(x, y, z);

      // Color variation (bright white)
      const brightness = 0.85 + Math.random() * 0.15;
      colors.push(brightness, brightness, brightness);

      // Size variation based on depth
      sizes.push(2.0 + depthVariation * 10);
    }
  }

  // Add more particles for denser areas (coastlines, mountains)
  for (let i = 0; i < particleCount * 0.3; i++) {
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;

    const lat = 90 - (phi * 180 / Math.PI);
    const lon = (theta * 180 / Math.PI) - 180;

    const isLand = isPointOnLand(lat, lon, continentData);

    if (isLand) {
      const depthVariation = Math.random() * 0.08;
      const radius = baseRadius + depthVariation;

      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.sin(theta);

      positions.push(x, y, z);

      const brightness = 0.7 + Math.random() * 0.3;
      colors.push(brightness, brightness, brightness);

      sizes.push(1.2 + Math.random() * 1.5);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      pointTexture: { value: createCircleTexture() }
    },
    vertexShader: `
      attribute float size;
      attribute vec3 color;
      varying vec3 vColor;
      varying float vDistance;

      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vDistance = -mvPosition.z;
        gl_PointSize = size * (300.0 / vDistance);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D pointTexture;
      varying vec3 vColor;
      varying float vDistance;

      void main() {
        vec4 texColor = texture2D(pointTexture, gl_PointCoord);
        if (texColor.a < 0.05) discard;

        vec3 boostedColor = vColor * 1.8;
        float alpha = texColor.a;
        gl_FragColor = vec4(boostedColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true
  });

  return new THREE.Points(geometry, material);
}

// Create circular texture for particles
function createCircleTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get 2d context');
  const center = size / 2;
  const radius = size / 2 - 2;

  const gradient = ctx.createRadialGradient(center, center, 0, center, center, radius);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.8)');
  gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.3)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

// Simplified continent boundary data
function generateContinentData(): { lat: number; lon: number; radius: number }[] {
  const data: { lat: number; lon: number; radius: number }[] = [];

  // North America
  const northAmerica = [
    { lat: 70, lon: -160, radius: 15 },
    { lat: 65, lon: -140, radius: 12 },
    { lat: 60, lon: -120, radius: 18 },
    { lat: 55, lon: -100, radius: 15 },
    { lat: 50, lon: -90, radius: 12 },
    { lat: 45, lon: -75, radius: 10 },
    { lat: 40, lon: -100, radius: 18 },
    { lat: 35, lon: -110, radius: 12 },
    { lat: 30, lon: -95, radius: 10 },
    { lat: 25, lon: -100, radius: 8 },
    { lat: 20, lon: -105, radius: 6 },
    { lat: 48, lon: -60, radius: 8 },
    { lat: 65, lon: -45, radius: 10 },
    { lat: 72, lon: -40, radius: 8 },
    { lat: 75, lon: -80, radius: 12 },
    { lat: 70, lon: -100, radius: 10 },
  ];

  // South America
  const southAmerica = [
    { lat: 10, lon: -75, radius: 8 },
    { lat: 5, lon: -60, radius: 12 },
    { lat: 0, lon: -50, radius: 15 },
    { lat: -5, lon: -55, radius: 18 },
    { lat: -10, lon: -50, radius: 15 },
    { lat: -15, lon: -55, radius: 12 },
    { lat: -20, lon: -50, radius: 15 },
    { lat: -25, lon: -55, radius: 10 },
    { lat: -30, lon: -60, radius: 8 },
    { lat: -35, lon: -65, radius: 8 },
    { lat: -40, lon: -68, radius: 6 },
    { lat: -45, lon: -70, radius: 5 },
    { lat: -50, lon: -72, radius: 4 },
  ];

  // Europe
  const europe = [
    { lat: 70, lon: 25, radius: 10 },
    { lat: 65, lon: 15, radius: 8 },
    { lat: 60, lon: 10, radius: 10 },
    { lat: 55, lon: 0, radius: 8 },
    { lat: 52, lon: 5, radius: 10 },
    { lat: 50, lon: 10, radius: 12 },
    { lat: 48, lon: 15, radius: 10 },
    { lat: 45, lon: 10, radius: 8 },
    { lat: 42, lon: 15, radius: 8 },
    { lat: 40, lon: 0, radius: 6 },
    { lat: 38, lon: -5, radius: 5 },
    { lat: 55, lon: -5, radius: 6 },
    { lat: 58, lon: -3, radius: 5 },
  ];

  // Africa
  const africa = [
    { lat: 35, lon: 0, radius: 8 },
    { lat: 30, lon: 10, radius: 12 },
    { lat: 25, lon: 20, radius: 15 },
    { lat: 20, lon: 10, radius: 18 },
    { lat: 15, lon: 0, radius: 15 },
    { lat: 10, lon: 10, radius: 18 },
    { lat: 5, lon: 20, radius: 15 },
    { lat: 0, lon: 25, radius: 15 },
    { lat: -5, lon: 20, radius: 18 },
    { lat: -10, lon: 25, radius: 15 },
    { lat: -15, lon: 30, radius: 12 },
    { lat: -20, lon: 25, radius: 10 },
    { lat: -25, lon: 28, radius: 8 },
    { lat: -30, lon: 25, radius: 6 },
    { lat: -33, lon: 22, radius: 5 },
    { lat: 32, lon: 35, radius: 6 },
    { lat: 28, lon: 32, radius: 5 },
    { lat: 5, lon: 40, radius: 10 },
  ];

  // Asia
  const asia = [
    { lat: 70, lon: 100, radius: 20 },
    { lat: 65, lon: 80, radius: 18 },
    { lat: 60, lon: 60, radius: 15 },
    { lat: 55, lon: 40, radius: 12 },
    { lat: 50, lon: 50, radius: 18 },
    { lat: 45, lon: 80, radius: 20 },
    { lat: 40, lon: 100, radius: 18 },
    { lat: 35, lon: 110, radius: 15 },
    { lat: 30, lon: 100, radius: 18 },
    { lat: 25, lon: 85, radius: 12 },
    { lat: 20, lon: 80, radius: 10 },
    { lat: 15, lon: 100, radius: 12 },
    { lat: 10, lon: 105, radius: 8 },
    { lat: 5, lon: 100, radius: 6 },
    { lat: 35, lon: 135, radius: 8 },
    { lat: 38, lon: 138, radius: 6 },
    { lat: 35, lon: 128, radius: 4 },
    { lat: 40, lon: 45, radius: 8 },
    { lat: 32, lon: 55, radius: 10 },
    { lat: 25, lon: 55, radius: 8 },
    { lat: 20, lon: 45, radius: 6 },
    { lat: 55, lon: 130, radius: 12 },
    { lat: 50, lon: 140, radius: 10 },
    { lat: 60, lon: 150, radius: 8 },
    { lat: 65, lon: 160, radius: 6 },
    { lat: 70, lon: 140, radius: 10 },
  ];

  // Australia
  const australia = [
    { lat: -15, lon: 130, radius: 10 },
    { lat: -20, lon: 120, radius: 12 },
    { lat: -25, lon: 130, radius: 15 },
    { lat: -30, lon: 135, radius: 12 },
    { lat: -35, lon: 140, radius: 10 },
    { lat: -25, lon: 145, radius: 10 },
    { lat: -20, lon: 145, radius: 8 },
    { lat: -40, lon: 145, radius: 6 },
    { lat: -42, lon: 147, radius: 4 },
  ];

  // New Zealand
  const newZealand = [
    { lat: -40, lon: 175, radius: 4 },
    { lat: -44, lon: 170, radius: 3 },
  ];

  // Indonesia
  const indonesia = [
    { lat: 0, lon: 110, radius: 6 },
    { lat: -2, lon: 115, radius: 8 },
    { lat: -5, lon: 120, radius: 6 },
    { lat: -7, lon: 110, radius: 4 },
    { lat: -8, lon: 115, radius: 4 },
    { lat: 2, lon: 100, radius: 6 },
    { lat: 0, lon: 100, radius: 5 },
    { lat: -2, lon: 140, radius: 8 },
    { lat: -5, lon: 140, radius: 6 },
  ];

  // Antarctica
  const antarctica = [
    { lat: -75, lon: 0, radius: 15 },
    { lat: -75, lon: 60, radius: 15 },
    { lat: -75, lon: 120, radius: 15 },
    { lat: -75, lon: 180, radius: 15 },
    { lat: -75, lon: -60, radius: 15 },
    { lat: -75, lon: -120, radius: 15 },
    { lat: -80, lon: 0, radius: 18 },
    { lat: -80, lon: 90, radius: 18 },
    { lat: -80, lon: -90, radius: 18 },
    { lat: -80, lon: 180, radius: 18 },
  ];

  // Greenland
  const greenland = [
    { lat: 72, lon: -40, radius: 12 },
    { lat: 75, lon: -35, radius: 10 },
    { lat: 78, lon: -30, radius: 8 },
    { lat: 70, lon: -45, radius: 10 },
    { lat: 68, lon: -50, radius: 8 },
    { lat: 65, lon: -45, radius: 6 },
    { lat: 62, lon: -42, radius: 5 },
  ];

  data.push(
    ...northAmerica,
    ...southAmerica,
    ...europe,
    ...africa,
    ...asia,
    ...australia,
    ...newZealand,
    ...indonesia,
    ...antarctica,
    ...greenland
  );

  return data;
}

// Check if a point is on land
function isPointOnLand(lat: number, lon: number, continentData: { lat: number; lon: number; radius: number }[]): boolean {
  for (const point of continentData) {
    const distance = Math.sqrt(
      (lat - point.lat) ** 2 +
      (lon - point.lon) ** 2
    );

    if (distance < point.radius) {
      // Add some noise to make edges more organic
      const noise = Math.random() * 3;
      if (distance < point.radius - noise) {
        return true;
      }
    }
  }
  return false;
}
