// Reglas del semantic de clientes. Ajustables sin tocar la lógica.

// Errores de dedo tolerados por palabra ("gomes" ≈ "gomez") y largo mínimo para tolerarlos
// (en palabras cortas una letra cambia todo: "ana" ≠ "ina")
export const MAX_TYPO_DISTANCE: number = 1;
export const MIN_WORD_LENGTH_FOR_TYPO: number = 4;

// Palabras mínimas en el nombre para compararlo: con una sola ("dulce") coincidiría con cualquiera
export const MIN_NAME_WORDS: number = 2;
