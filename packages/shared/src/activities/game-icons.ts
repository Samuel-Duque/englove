import { z } from 'zod';

export type GameIconCategory =
  | 'animales'
  | 'comida'
  | 'naturaleza'
  | 'escuela'
  | 'hogar'
  | 'transporte'
  | 'acciones'
  | 'emociones';

export const GAME_ICON_CATEGORY_LABELS: Record<GameIconCategory, string> = {
  animales: 'Animales',
  comida: 'Comida',
  naturaleza: 'Naturaleza',
  escuela: 'Escuela',
  hogar: 'Hogar y objetos',
  transporte: 'Transporte y lugares',
  acciones: 'Acciones',
  emociones: 'Emociones',
};

export const GAME_ICON_CATALOG = [
  // Animales (10)
  { key: 'dog', label: 'Perro', category: 'animales' },
  { key: 'cat', label: 'Gato', category: 'animales' },
  { key: 'bird', label: 'Pájaro', category: 'animales' },
  { key: 'fish', label: 'Pez', category: 'animales' },
  { key: 'rabbit', label: 'Conejo', category: 'animales' },
  { key: 'bear', label: 'Oso', category: 'animales' },
  { key: 'lion', label: 'León', category: 'animales' },
  { key: 'turtle', label: 'Tortuga', category: 'animales' },
  { key: 'butterfly', label: 'Mariposa', category: 'animales' },
  { key: 'frog', label: 'Rana', category: 'animales' },

  // Comida (8)
  { key: 'apple', label: 'Manzana', category: 'comida' },
  { key: 'banana', label: 'Banano', category: 'comida' },
  { key: 'bread', label: 'Pan', category: 'comida' },
  { key: 'milk', label: 'Leche', category: 'comida' },
  { key: 'cake', label: 'Pastel', category: 'comida' },
  { key: 'pizza', label: 'Pizza', category: 'comida' },
  { key: 'carrot', label: 'Zanahoria', category: 'comida' },
  { key: 'water', label: 'Agua', category: 'comida' },

  // Naturaleza (8)
  { key: 'sun', label: 'Sol', category: 'naturaleza' },
  { key: 'moon', label: 'Luna', category: 'naturaleza' },
  { key: 'star', label: 'Estrella', category: 'naturaleza' },
  { key: 'cloud', label: 'Nube', category: 'naturaleza' },
  { key: 'rain', label: 'Lluvia', category: 'naturaleza' },
  { key: 'tree', label: 'Árbol', category: 'naturaleza' },
  { key: 'flower', label: 'Flor', category: 'naturaleza' },
  { key: 'mountain', label: 'Montaña', category: 'naturaleza' },

  // Escuela (8)
  { key: 'book', label: 'Libro', category: 'escuela' },
  { key: 'pencil', label: 'Lápiz', category: 'escuela' },
  { key: 'backpack', label: 'Maleta', category: 'escuela' },
  { key: 'clock', label: 'Reloj', category: 'escuela' },
  { key: 'globe', label: 'Planeta', category: 'escuela' },
  { key: 'music', label: 'Música', category: 'escuela' },
  { key: 'paint', label: 'Pintura', category: 'escuela' },
  { key: 'lightbulb', label: 'Idea', category: 'escuela' },

  // Hogar y objetos (8)
  { key: 'house', label: 'Casa', category: 'hogar' },
  { key: 'bed', label: 'Cama', category: 'hogar' },
  { key: 'chair', label: 'Silla', category: 'hogar' },
  { key: 'cup', label: 'Taza', category: 'hogar' },
  { key: 'key', label: 'Llave', category: 'hogar' },
  { key: 'gift', label: 'Regalo', category: 'hogar' },
  { key: 'phone', label: 'Teléfono', category: 'hogar' },
  { key: 'camera', label: 'Cámara', category: 'hogar' },

  // Transporte y lugares (6)
  { key: 'car', label: 'Carro', category: 'transporte' },
  { key: 'bus', label: 'Bus', category: 'transporte' },
  { key: 'bike', label: 'Bicicleta', category: 'transporte' },
  { key: 'plane', label: 'Avión', category: 'transporte' },
  { key: 'boat', label: 'Barco', category: 'transporte' },
  { key: 'park', label: 'Parque', category: 'transporte' },

  // Acciones y emociones (8)
  { key: 'run', label: 'Correr', category: 'acciones' },
  { key: 'sleep', label: 'Dormir', category: 'acciones' },
  { key: 'eat', label: 'Comer', category: 'acciones' },
  { key: 'read', label: 'Leer', category: 'acciones' },
  { key: 'happy', label: 'Feliz', category: 'emociones' },
  { key: 'sad', label: 'Triste', category: 'emociones' },
  { key: 'surprised', label: 'Sorprendido', category: 'emociones' },
  { key: 'trophy', label: 'Trofeo', category: 'emociones' },
] as const;

export type GameIconCatalogEntry = (typeof GAME_ICON_CATALOG)[number];
export type GameIconKey = GameIconCatalogEntry['key'];

export const GAME_ICON_KEYS: readonly [GameIconKey, ...GameIconKey[]] = [
  GAME_ICON_CATALOG[0].key,
  ...GAME_ICON_CATALOG.slice(1).map((entry) => entry.key),
];

export const GameIconKeySchema = z.enum(GAME_ICON_KEYS, {
  message: 'Clave de icono de microjuego no reconocida',
});

const GAME_ICON_KEY_SET: ReadonlySet<string> = new Set(GAME_ICON_CATALOG.map((entry) => entry.key));

export function isGameIconKey(val: unknown): val is GameIconKey {
  return typeof val === 'string' && GAME_ICON_KEY_SET.has(val);
}

export function getGameIconEntry(key: GameIconKey): GameIconCatalogEntry | undefined {
  return GAME_ICON_CATALOG.find((entry) => entry.key === key);
}
