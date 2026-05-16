import DepthGlobe from './components/DepthGlobe';

export default function App() {
  return (
    <div style={{
      width: '100vw',
      height: '100vh',
      background: '#000',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    }}>
      <DepthGlobe
        className="globe-container"
        size={800}
      />
    </div>
  );
}
