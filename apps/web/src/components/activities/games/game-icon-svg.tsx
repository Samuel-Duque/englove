import React from 'react';
import {
  Apple,
  Backpack,
  Bed,
  Bike,
  Bird,
  BookOpen,
  BookOpenText,
  Bus,
  Cake,
  Camera,
  Car,
  Carrot,
  Cat,
  Clock,
  Cloud,
  CloudRain,
  Coffee,
  Dog,
  Droplets,
  Fish,
  Flower2,
  Footprints,
  Frown,
  Gift,
  Globe,
  Home,
  Key,
  Lightbulb,
  Moon,
  Mountain,
  Music,
  Palette,
  Pencil,
  Phone,
  Pizza,
  Plane,
  Rabbit,
  Armchair,
  Ship,
  Smile,
  Sparkles,
  Star,
  Sun,
  Trees,
  Trophy,
  Turtle,
  Utensils,
  Wheat,
} from 'lucide-react';
import type { GameIconKey } from '@upward-english/shared';

interface GameIconSvgProps {
  iconKey: GameIconKey;
  className?: string;
  size?: number;
}

const ICON_COLORS: Record<GameIconKey, string> = {
  dog: '#B45309',
  cat: '#C2410C',
  bird: '#0284C7',
  fish: '#0369A1',
  rabbit: '#BE185D',
  bear: '#78350F',
  lion: '#D97706',
  turtle: '#15803D',
  butterfly: '#7C3AED',
  frog: '#16A34A',
  apple: '#DC2626',
  banana: '#CA8A04',
  bread: '#B45309',
  milk: '#2563EB',
  cake: '#DB2777',
  pizza: '#EA580C',
  carrot: '#EA580C',
  water: '#0284C7',
  sun: '#D97706',
  moon: '#4338CA',
  star: '#CA8A04',
  cloud: '#475569',
  rain: '#0284C7',
  tree: '#15803D',
  flower: '#DB2777',
  mountain: '#475569',
  book: '#2563EB',
  pencil: '#D97706',
  backpack: '#B91C1C',
  clock: '#334155',
  globe: '#0369A1',
  music: '#7C3AED',
  paint: '#DB2777',
  lightbulb: '#CA8A04',
  house: '#C6470B',
  bed: '#4338CA',
  chair: '#78350F',
  cup: '#9A3412',
  key: '#B45309',
  gift: '#DC2626',
  phone: '#0F766E',
  camera: '#334155',
  car: '#DC2626',
  bus: '#D97706',
  bike: '#059669',
  plane: '#0284C7',
  boat: '#0369A1',
  park: '#15803D',
  run: '#C6470B',
  sleep: '#4338CA',
  eat: '#EA580C',
  read: '#2563EB',
  happy: '#D97706',
  sad: '#475569',
  surprised: '#7C3AED',
  trophy: '#CA8A04',
};

function CustomAnimalBadge({
  kind,
  size,
  color,
}: {
  kind: 'bear' | 'lion' | 'butterfly' | 'frog' | 'banana' | 'milk';
  size: number;
  color: string;
}) {
  if (kind === 'bear') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="7" cy="7" r="2.5" />
        <circle cx="17" cy="7" r="2.5" />
        <circle cx="12" cy="13" r="6.5" />
        <circle cx="9.8" cy="12" r="0.8" fill={color} />
        <circle cx="14.2" cy="12" r="0.8" fill={color} />
        <path d="M10.5 15.5c1 1 2 1 3 0" />
      </svg>
    );
  }
  if (kind === 'lion') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" strokeDasharray="3 2" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="10.2" cy="11.2" r="0.7" fill={color} />
        <circle cx="13.8" cy="11.2" r="0.7" fill={color} />
        <path d="M10.8 14h2.4" />
      </svg>
    );
  }
  if (kind === 'butterfly') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 6v12" />
        <path d="M12 10c-2-4-7-5-7-1 0 3 3 4 7 3" />
        <path d="M12 10c2-4 7-5 7-1 0 3-3 4-7 3" />
        <path d="M12 14c-2.5 0-5.5 1.5-5 4 .5 2 3.5 1 5-2" />
        <path d="M12 14c2.5 0 5.5 1.5 5 4-.5 2-3.5 1-5-2" />
      </svg>
    );
  }
  if (kind === 'frog') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="8" cy="8" r="2.2" />
        <circle cx="16" cy="8" r="2.2" />
        <ellipse cx="12" cy="14" rx="7" ry="5" />
        <path d="M9 15c2 1.5 4 1.5 6 0" />
      </svg>
    );
  }
  if (kind === 'banana') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 17c5 2 11-1 14-9l-1-3c-2 4-6 8-12 9l-1 3Z" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 7l2-3h4l2 3v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V7Z" />
      <path d="M8 11h8" />
    </svg>
  );
}

export function GameIconSvg({ iconKey, className = '', size = 24 }: GameIconSvgProps) {
  const color = ICON_COLORS[iconKey] ?? '#4A2511';
  const commonProps = {
    size,
    strokeWidth: 2.1,
    color,
    'aria-hidden': true as const,
    className,
  };

  switch (iconKey) {
    case 'dog':
      return <Dog {...commonProps} />;
    case 'cat':
      return <Cat {...commonProps} />;
    case 'bird':
      return <Bird {...commonProps} />;
    case 'fish':
      return <Fish {...commonProps} />;
    case 'rabbit':
      return <Rabbit {...commonProps} />;
    case 'bear':
      return <CustomAnimalBadge kind="bear" size={size} color={color} />;
    case 'lion':
      return <CustomAnimalBadge kind="lion" size={size} color={color} />;
    case 'turtle':
      return <Turtle {...commonProps} />;
    case 'butterfly':
      return <CustomAnimalBadge kind="butterfly" size={size} color={color} />;
    case 'frog':
      return <CustomAnimalBadge kind="frog" size={size} color={color} />;
    case 'apple':
      return <Apple {...commonProps} />;
    case 'banana':
      return <CustomAnimalBadge kind="banana" size={size} color={color} />;
    case 'bread':
      return <Wheat {...commonProps} />;
    case 'milk':
      return <CustomAnimalBadge kind="milk" size={size} color={color} />;
    case 'cake':
      return <Cake {...commonProps} />;
    case 'pizza':
      return <Pizza {...commonProps} />;
    case 'carrot':
      return <Carrot {...commonProps} />;
    case 'water':
      return <Droplets {...commonProps} />;
    case 'sun':
      return <Sun {...commonProps} />;
    case 'moon':
      return <Moon {...commonProps} />;
    case 'star':
      return <Star {...commonProps} />;
    case 'cloud':
      return <Cloud {...commonProps} />;
    case 'rain':
      return <CloudRain {...commonProps} />;
    case 'tree':
      return <Trees {...commonProps} />;
    case 'flower':
      return <Flower2 {...commonProps} />;
    case 'mountain':
      return <Mountain {...commonProps} />;
    case 'book':
      return <BookOpen {...commonProps} />;
    case 'pencil':
      return <Pencil {...commonProps} />;
    case 'backpack':
      return <Backpack {...commonProps} />;
    case 'clock':
      return <Clock {...commonProps} />;
    case 'globe':
      return <Globe {...commonProps} />;
    case 'music':
      return <Music {...commonProps} />;
    case 'paint':
      return <Palette {...commonProps} />;
    case 'lightbulb':
      return <Lightbulb {...commonProps} />;
    case 'house':
      return <Home {...commonProps} />;
    case 'bed':
      return <Bed {...commonProps} />;
    case 'chair':
      return <Armchair {...commonProps} />;
    case 'cup':
      return <Coffee {...commonProps} />;
    case 'key':
      return <Key {...commonProps} />;
    case 'gift':
      return <Gift {...commonProps} />;
    case 'phone':
      return <Phone {...commonProps} />;
    case 'camera':
      return <Camera {...commonProps} />;
    case 'car':
      return <Car {...commonProps} />;
    case 'bus':
      return <Bus {...commonProps} />;
    case 'bike':
      return <Bike {...commonProps} />;
    case 'plane':
      return <Plane {...commonProps} />;
    case 'boat':
      return <Ship {...commonProps} />;
    case 'park':
      return <Trees {...commonProps} />;
    case 'run':
      return <Footprints {...commonProps} />;
    case 'sleep':
      return <Moon {...commonProps} />;
    case 'eat':
      return <Utensils {...commonProps} />;
    case 'read':
      return <BookOpenText {...commonProps} />;
    case 'happy':
      return <Smile {...commonProps} />;
    case 'sad':
      return <Frown {...commonProps} />;
    case 'surprised':
      return <Sparkles {...commonProps} />;
    case 'trophy':
      return <Trophy {...commonProps} />;
  }
}
