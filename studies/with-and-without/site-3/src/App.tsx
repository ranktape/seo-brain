import { Route, Routes } from 'react-router-dom';
import Footer from './components/Footer';
import Nav from './components/Nav';
import About from './pages/About';
import Classes from './pages/Classes';
import Contact from './pages/Contact';
import Home from './pages/Home';
import Journal from './pages/Journal';
import Questions from './pages/Questions';
import WhyGlazesRun from './pages/WhyGlazesRun';
import YourFirstBowl from './pages/YourFirstBowl';

export default function App() {
  return (
    <>
      <Nav />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/classes" element={<Classes />} />
          <Route path="/about" element={<About />} />
          <Route path="/questions" element={<Questions />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/journal/your-first-bowl" element={<YourFirstBowl />} />
          <Route path="/journal/why-glazes-run" element={<WhyGlazesRun />} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}
