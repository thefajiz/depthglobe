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
      color: 0x080810,
      transparent: true,
      opacity: 0.97,
    });
    const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
    sphere.renderOrder = 0;
    globe.add(sphere);

    // Create inner glow sphere
    const innerGlowGeometry = new THREE.SphereGeometry(0.99, 64, 64);
    const innerGlowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0x3a3a5e) },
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
          float intensity = pow(0.7 - dot(vNormal, vPositionNormal), 2.0);
          gl_FragColor = vec4(glowColor, intensity * 0.6);
        }
      `,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      transparent: true
    });
    const innerGlow = new THREE.Mesh(innerGlowGeometry, innerGlowMaterial);
    globe.add(innerGlow);

    // Create outer glow
    const outerGlowGeometry = new THREE.SphereGeometry(1.2, 64, 64);
    const outerGlowMaterial = new THREE.ShaderMaterial({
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
          float intensity = pow(0.35 - dot(vNormal, vPositionNormal), 2.0);
          gl_FragColor = vec4(glowColor, intensity * 0.25);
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

    // Lighting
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
        width: size,
        height: size,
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
  const continentData = generateContinentData();

  const baseRadius = 1.0;
  const particleCount = 150000;

  // Main land particles with depth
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
      // Add depth variation for land particles - creates 3D relief effect
      const depthVariation = Math.random() * 0.2 + 0.02;
      const radius = baseRadius + depthVariation;

      // Convert spherical to cartesian
      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.sin(theta);

      positions.push(x, y, z);

      // Color variation (bright white to light gray)
      const brightness = 0.85 + Math.random() * 0.15;
      colors.push(brightness, brightness, brightness);

      // Size variation based on depth
      sizes.push(2.5 + depthVariation * 12);
    }
  }

  // Add more particles for denser areas
  for (let i = 0; i < particleCount * 0.4; i++) {
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;

    const lat = 90 - (phi * 180 / Math.PI);
    const lon = (theta * 180 / Math.PI) - 180;

    const isLand = isPointOnLand(lat, lon, continentData);

    if (isLand) {
      const depthVariation = Math.random() * 0.1 + 0.01;
      const radius = baseRadius + depthVariation;

      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.sin(theta);

      positions.push(x, y, z);

      const brightness = 0.75 + Math.random() * 0.25;
      colors.push(brightness, brightness, brightness);

      sizes.push(1.5 + Math.random() * 2.0);
    }
  }

  // Add peak particles (highest elevation)
  for (let i = 0; i < particleCount * 0.25; i++) {
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;

    const lat = 90 - (phi * 180 / Math.PI);
    const lon = (theta * 180 / Math.PI) - 180;

    const isLand = isPointOnLand(lat, lon, continentData);

    if (isLand) {
      const depthVariation = Math.random() * 0.08 + 0.18;
      const radius = baseRadius + depthVariation;

      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.sin(theta);

      positions.push(x, y, z);

      const brightness = 0.95 + Math.random() * 0.05;
      colors.push(brightness, brightness, brightness);

      sizes.push(1.0 + Math.random() * 1.5);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));

  // Custom shader for soft glowing particles
  const material = new THREE.ShaderMaterial({
    uniforms: {
      pointTexture: { value: createCircleTexture() }
    },
    vertexShader: `
      attribute float size;
      attribute vec3 color;
      varying vec3 vColor;
      varying float vDepth;

      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vDepth = length(position) - 1.0;
        gl_PointSize = size * (300.0 / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D pointTexture;
      varying vec3 vColor;
      varying float vDepth;

      void main() {
        vec4 texColor = texture2D(pointTexture, gl_PointCoord);
        if (texColor.a < 0.01) discard;

        // Boost brightness based on depth
        float depthBoost = 1.0 + vDepth * 2.0;
        vec3 finalColor = vColor * depthBoost * 1.5;

        gl_FragColor = vec4(finalColor, texColor.a * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexColors: true
  });

  return new THREE.Points(geometry, material);
}

// Create soft circular texture for particles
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
  gradient.addColorStop(0.15, 'rgba(255, 255, 255, 0.9)');
  gradient.addColorStop(0.4, 'rgba(255, 255, 255, 0.5)');
  gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.2)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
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

// Comprehensive continent boundary data
function generateContinentData(): { lat: number; lon: number; radius: number }[] {
  const data: { lat: number; lon: number; radius: number }[] = [];

  // North America - detailed
  const northAmerica = [
    // Alaska
    { lat: 65, lon: -155, radius: 12 },
    { lat: 63, lon: -150, radius: 10 },
    { lat: 60, lon: -145, radius: 8 },
    { lat: 58, lon: -135, radius: 8 },
    // Canada
    { lat: 70, lon: -125, radius: 15 },
    { lat: 68, lon: -100, radius: 18 },
    { lat: 65, lon: -110, radius: 15 },
    { lat: 62, lon: -120, radius: 12 },
    { lat: 60, lon: -115, radius: 15 },
    { lat: 58, lon: -100, radius: 15 },
    { lat: 55, lon: -110, radius: 12 },
    { lat: 52, lon: -120, radius: 10 },
    { lat: 55, lon: -90, radius: 12 },
    { lat: 50, lon: -95, radius: 12 },
    // Eastern Canada
    { lat: 55, lon: -75, radius: 12 },
    { lat: 52, lon: -70, radius: 10 },
    { lat: 50, lon: -65, radius: 10 },
    { lat: 48, lon: -55, radius: 8 },
    { lat: 47, lon: -60, radius: 7 },
    // Great Lakes region
    { lat: 46, lon: -85, radius: 10 },
    { lat: 44, lon: -80, radius: 8 },
    // USA
    { lat: 48, lon: -120, radius: 10 },
    { lat: 45, lon: -115, radius: 12 },
    { lat: 42, lon: -110, radius: 12 },
    { lat: 40, lon: -105, radius: 15 },
    { lat: 38, lon: -100, radius: 12 },
    { lat: 35, lon: -95, radius: 12 },
    { lat: 32, lon: -100, radius: 10 },
    { lat: 30, lon: -95, radius: 10 },
    { lat: 28, lon: -98, radius: 8 },
    // West coast
    { lat: 45, lon: -122, radius: 6 },
    { lat: 40, lon: -122, radius: 6 },
    { lat: 37, lon: -120, radius: 8 },
    { lat: 35, lon: -118, radius: 6 },
    { lat: 33, lon: -116, radius: 5 },
    // East coast
    { lat: 42, lon: -72, radius: 8 },
    { lat: 40, lon: -75, radius: 8 },
    { lat: 37, lon: -78, radius: 8 },
    { lat: 35, lon: -80, radius: 8 },
    { lat: 32, lon: -82, radius: 6 },
    { lat: 30, lon: -85, radius: 8 },
    { lat: 28, lon: -82, radius: 5 },
    { lat: 26, lon: -80, radius: 4 },
    // Mexico
    { lat: 28, lon: -105, radius: 8 },
    { lat: 25, lon: -102, radius: 10 },
    { lat: 22, lon: -100, radius: 8 },
    { lat: 20, lon: -98, radius: 8 },
    { lat: 18, lon: -95, radius: 6 },
    { lat: 22, lon: -105, radius: 5 },
    { lat: 25, lon: -110, radius: 5 },
    { lat: 28, lon: -112, radius: 4 },
  ];

  // Central America and Caribbean
  const centralAmerica = [
    { lat: 16, lon: -90, radius: 5 },
    { lat: 14, lon: -88, radius: 4 },
    { lat: 12, lon: -85, radius: 4 },
    { lat: 10, lon: -84, radius: 4 },
    { lat: 8, lon: -80, radius: 4 },
    // Caribbean islands
    { lat: 22, lon: -78, radius: 4 },
    { lat: 20, lon: -75, radius: 3 },
    { lat: 18, lon: -70, radius: 3 },
    { lat: 18, lon: -66, radius: 2 },
  ];

  // South America - detailed
  const southAmerica = [
    // Northern coast
    { lat: 10, lon: -68, radius: 8 },
    { lat: 8, lon: -72, radius: 6 },
    { lat: 6, lon: -75, radius: 5 },
    { lat: 5, lon: -55, radius: 8 },
    { lat: 2, lon: -50, radius: 10 },
    // Amazon region
    { lat: 0, lon: -55, radius: 15 },
    { lat: -3, lon: -60, radius: 18 },
    { lat: -5, lon: -55, radius: 15 },
    { lat: -8, lon: -50, radius: 12 },
    // Brazil
    { lat: -5, lon: -45, radius: 10 },
    { lat: -8, lon: -40, radius: 12 },
    { lat: -10, lon: -45, radius: 15 },
    { lat: -12, lon: -50, radius: 12 },
    { lat: -15, lon: -48, radius: 12 },
    { lat: -18, lon: -45, radius: 10 },
    { lat: -20, lon: -50, radius: 12 },
    { lat: -22, lon: -48, radius: 8 },
    { lat: -25, lon: -50, radius: 8 },
    // West coast / Andes
    { lat: -5, lon: -78, radius: 5 },
    { lat: -10, lon: -76, radius: 6 },
    { lat: -15, lon: -72, radius: 8 },
    { lat: -18, lon: -68, radius: 6 },
    { lat: -22, lon: -65, radius: 8 },
    { lat: -25, lon: -60, radius: 10 },
    // Argentina
    { lat: -28, lon: -58, radius: 8 },
    { lat: -32, lon: -62, radius: 10 },
    { lat: -35, lon: -65, radius: 8 },
    { lat: -38, lon: -68, radius: 6 },
    { lat: -42, lon: -70, radius: 6 },
    { lat: -45, lon: -70, radius: 5 },
    { lat: -48, lon: -72, radius: 4 },
    { lat: -52, lon: -70, radius: 4 },
  ];

  // Europe - detailed
  const europe = [
    // Scandinavia
    { lat: 70, lon: 25, radius: 8 },
    { lat: 68, lon: 18, radius: 6 },
    { lat: 65, lon: 15, radius: 8 },
    { lat: 62, lon: 10, radius: 8 },
    { lat: 60, lon: 5, radius: 6 },
    { lat: 58, lon: 8, radius: 5 },
    // Finland
    { lat: 65, lon: 26, radius: 6 },
    { lat: 62, lon: 28, radius: 6 },
    { lat: 60, lon: 25, radius: 6 },
    // British Isles
    { lat: 55, lon: -4, radius: 6 },
    { lat: 52, lon: -2, radius: 6 },
    { lat: 54, lon: -7, radius: 4 },
    // Western Europe
    { lat: 50, lon: 4, radius: 6 },
    { lat: 48, lon: 2, radius: 6 },
    { lat: 47, lon: 7, radius: 5 },
    { lat: 45, lon: 5, radius: 5 },
    // Germany/Poland
    { lat: 52, lon: 10, radius: 8 },
    { lat: 50, lon: 15, radius: 8 },
    { lat: 52, lon: 20, radius: 6 },
    // Iberian Peninsula
    { lat: 42, lon: -5, radius: 8 },
    { lat: 40, lon: -4, radius: 8 },
    { lat: 38, lon: -6, radius: 6 },
    { lat: 38, lon: -8, radius: 4 },
    // Italy
    { lat: 45, lon: 10, radius: 5 },
    { lat: 43, lon: 12, radius: 5 },
    { lat: 41, lon: 14, radius: 4 },
    { lat: 39, lon: 16, radius: 4 },
    { lat: 38, lon: 14, radius: 3 },
    // Balkans
    { lat: 45, lon: 18, radius: 6 },
    { lat: 42, lon: 22, radius: 6 },
    { lat: 40, lon: 22, radius: 5 },
    { lat: 38, lon: 24, radius: 4 },
    // Eastern Europe
    { lat: 55, lon: 25, radius: 8 },
    { lat: 52, lon: 30, radius: 10 },
    { lat: 50, lon: 35, radius: 8 },
    { lat: 48, lon: 32, radius: 8 },
  ];

  // Africa - detailed
  const africa = [
    // North Africa
    { lat: 35, lon: 0, radius: 8 },
    { lat: 32, lon: 5, radius: 10 },
    { lat: 28, lon: 0, radius: 12 },
    { lat: 25, lon: 10, radius: 15 },
    { lat: 22, lon: 5, radius: 12 },
    { lat: 20, lon: 15, radius: 12 },
    { lat: 32, lon: 15, radius: 8 },
    { lat: 30, lon: 25, radius: 6 },
    { lat: 28, lon: 30, radius: 5 },
    // Egypt / Nile
    { lat: 28, lon: 32, radius: 4 },
    { lat: 25, lon: 33, radius: 4 },
    { lat: 22, lon: 33, radius: 5 },
    // West Africa
    { lat: 15, lon: -5, radius: 10 },
    { lat: 12, lon: 0, radius: 12 },
    { lat: 10, lon: 5, radius: 10 },
    { lat: 8, lon: -5, radius: 8 },
    { lat: 6, lon: 0, radius: 8 },
    { lat: 5, lon: 8, radius: 6 },
    // Central Africa
    { lat: 5, lon: 18, radius: 12 },
    { lat: 2, lon: 20, radius: 10 },
    { lat: 0, lon: 25, radius: 12 },
    { lat: -3, lon: 20, radius: 12 },
    { lat: -5, lon: 25, radius: 10 },
    // East Africa
    { lat: 10, lon: 40, radius: 8 },
    { lat: 5, lon: 38, radius: 8 },
    { lat: 0, lon: 35, radius: 10 },
    { lat: -5, lon: 38, radius: 8 },
    { lat: -8, lon: 35, radius: 8 },
    // Horn of Africa
    { lat: 12, lon: 45, radius: 6 },
    { lat: 8, lon: 48, radius: 5 },
    { lat: 5, lon: 45, radius: 5 },
    // Southern Africa
    { lat: -10, lon: 30, radius: 10 },
    { lat: -15, lon: 28, radius: 12 },
    { lat: -18, lon: 25, radius: 10 },
    { lat: -22, lon: 28, radius: 10 },
    { lat: -25, lon: 30, radius: 8 },
    { lat: -28, lon: 25, radius: 8 },
    { lat: -32, lon: 22, radius: 6 },
    { lat: -34, lon: 20, radius: 5 },
    // Madagascar
    { lat: -18, lon: 46, radius: 5 },
    { lat: -22, lon: 45, radius: 4 },
  ];

  // Asia - detailed
  const asia = [
    // Russia
    { lat: 70, lon: 80, radius: 15 },
    { lat: 68, lon: 100, radius: 18 },
    { lat: 65, lon: 120, radius: 15 },
    { lat: 70, lon: 140, radius: 12 },
    { lat: 68, lon: 160, radius: 10 },
    { lat: 65, lon: 170, radius: 8 },
    { lat: 62, lon: 150, radius: 12 },
    { lat: 60, lon: 130, radius: 15 },
    { lat: 58, lon: 110, radius: 15 },
    { lat: 55, lon: 90, radius: 18 },
    { lat: 52, lon: 80, radius: 15 },
    { lat: 55, lon: 70, radius: 12 },
    { lat: 58, lon: 60, radius: 12 },
    { lat: 55, lon: 50, radius: 12 },
    { lat: 52, lon: 55, radius: 10 },
    // Central Asia
    { lat: 45, lon: 65, radius: 12 },
    { lat: 42, lon: 70, radius: 10 },
    { lat: 40, lon: 60, radius: 10 },
    { lat: 38, lon: 65, radius: 8 },
    // Middle East
    { lat: 38, lon: 45, radius: 8 },
    { lat: 35, lon: 50, radius: 8 },
    { lat: 32, lon: 55, radius: 8 },
    { lat: 28, lon: 50, radius: 6 },
    { lat: 25, lon: 52, radius: 5 },
    { lat: 22, lon: 48, radius: 6 },
    { lat: 18, lon: 45, radius: 6 },
    { lat: 15, lon: 48, radius: 5 },
    // Saudi Arabia
    { lat: 25, lon: 45, radius: 10 },
    { lat: 22, lon: 40, radius: 8 },
    { lat: 20, lon: 42, radius: 6 },
    // India
    { lat: 28, lon: 78, radius: 10 },
    { lat: 25, lon: 82, radius: 10 },
    { lat: 22, lon: 85, radius: 10 },
    { lat: 20, lon: 78, radius: 12 },
    { lat: 18, lon: 75, radius: 10 },
    { lat: 15, lon: 78, radius: 8 },
    { lat: 12, lon: 78, radius: 6 },
    { lat: 10, lon: 78, radius: 5 },
    // China
    { lat: 45, lon: 115, radius: 15 },
    { lat: 42, lon: 105, radius: 12 },
    { lat: 38, lon: 110, radius: 12 },
    { lat: 35, lon: 105, radius: 12 },
    { lat: 32, lon: 110, radius: 12 },
    { lat: 30, lon: 115, radius: 10 },
    { lat: 28, lon: 120, radius: 8 },
    { lat: 25, lon: 115, radius: 10 },
    { lat: 23, lon: 110, radius: 8 },
    // Tibet
    { lat: 32, lon: 88, radius: 10 },
    { lat: 30, lon: 92, radius: 8 },
    // Southeast Asia
    { lat: 20, lon: 100, radius: 8 },
    { lat: 18, lon: 102, radius: 6 },
    { lat: 15, lon: 105, radius: 8 },
    { lat: 12, lon: 103, radius: 6 },
    { lat: 10, lon: 105, radius: 5 },
    // Japan
    { lat: 40, lon: 140, radius: 5 },
    { lat: 38, lon: 138, radius: 5 },
    { lat: 35, lon: 138, radius: 5 },
    { lat: 33, lon: 132, radius: 4 },
    { lat: 32, lon: 130, radius: 3 },
    // Korea
    { lat: 38, lon: 127, radius: 4 },
    { lat: 36, lon: 128, radius: 4 },
    // Taiwan
    { lat: 24, lon: 121, radius: 3 },
    // Philippines
    { lat: 15, lon: 120, radius: 4 },
    { lat: 12, lon: 122, radius: 4 },
    { lat: 8, lon: 125, radius: 4 },
  ];

  // Australia - detailed
  const australia = [
    { lat: -12, lon: 132, radius: 8 },
    { lat: -15, lon: 128, radius: 10 },
    { lat: -18, lon: 122, radius: 10 },
    { lat: -22, lon: 118, radius: 10 },
    { lat: -25, lon: 122, radius: 12 },
    { lat: -28, lon: 130, radius: 12 },
    { lat: -30, lon: 138, radius: 10 },
    { lat: -32, lon: 145, radius: 10 },
    { lat: -35, lon: 140, radius: 8 },
    { lat: -38, lon: 145, radius: 6 },
    { lat: -25, lon: 135, radius: 15 },
    { lat: -22, lon: 142, radius: 10 },
    { lat: -18, lon: 145, radius: 8 },
    { lat: -15, lon: 142, radius: 6 },
    // Tasmania
    { lat: -42, lon: 147, radius: 4 },
  ];

  // New Zealand
  const newZealand = [
    { lat: -38, lon: 176, radius: 4 },
    { lat: -40, lon: 175, radius: 4 },
    { lat: -44, lon: 170, radius: 4 },
    { lat: -46, lon: 168, radius: 3 },
  ];

  // Indonesia
  const indonesia = [
    // Sumatra
    { lat: 3, lon: 100, radius: 5 },
    { lat: 0, lon: 102, radius: 6 },
    { lat: -2, lon: 104, radius: 5 },
    // Borneo
    { lat: 2, lon: 115, radius: 8 },
    { lat: 0, lon: 115, radius: 8 },
    { lat: -2, lon: 115, radius: 6 },
    // Java
    { lat: -7, lon: 110, radius: 4 },
    { lat: -7, lon: 115, radius: 3 },
    // Sulawesi
    { lat: -2, lon: 120, radius: 5 },
    { lat: -4, lon: 122, radius: 4 },
    // Papua
    { lat: -4, lon: 138, radius: 8 },
    { lat: -5, lon: 142, radius: 6 },
  ];

  // Antarctica
  const antarctica = [
    { lat: -72, lon: 0, radius: 15 },
    { lat: -72, lon: 45, radius: 15 },
    { lat: -72, lon: 90, radius: 15 },
    { lat: -72, lon: 135, radius: 15 },
    { lat: -72, lon: 180, radius: 15 },
    { lat: -72, lon: -45, radius: 15 },
    { lat: -72, lon: -90, radius: 15 },
    { lat: -72, lon: -135, radius: 15 },
    { lat: -78, lon: 0, radius: 18 },
    { lat: -78, lon: 60, radius: 18 },
    { lat: -78, lon: 120, radius: 18 },
    { lat: -78, lon: 180, radius: 18 },
    { lat: -78, lon: -60, radius: 18 },
    { lat: -78, lon: -120, radius: 18 },
    { lat: -65, lon: -60, radius: 10 },
  ];

  // Greenland
  const greenland = [
    { lat: 72, lon: -40, radius: 12 },
    { lat: 75, lon: -38, radius: 10 },
    { lat: 78, lon: -35, radius: 8 },
    { lat: 80, lon: -30, radius: 6 },
    { lat: 70, lon: -45, radius: 10 },
    { lat: 68, lon: -50, radius: 8 },
    { lat: 65, lon: -45, radius: 8 },
    { lat: 62, lon: -43, radius: 6 },
  ];

  // Arctic islands
  const arctic = [
    { lat: 78, lon: 20, radius: 6 },
    { lat: 80, lon: 50, radius: 8 },
    { lat: 75, lon: 100, radius: 10 },
    { lat: 72, lon: 130, radius: 8 },
  ];

  data.push(
    ...northAmerica,
    ...centralAmerica,
    ...southAmerica,
    ...europe,
    ...africa,
    ...asia,
    ...australia,
    ...newZealand,
    ...indonesia,
    ...antarctica,
    ...greenland,
    ...arctic
  );

  return data;
}
