// Diccionarios que usa el lexer de clientes para normalizar y categorizar palabras.
// Sacados de los datos reales de customers.

// Palabras de unión: no identifican a nadie, se marcan PARTICLE y se ignoran al comparar.
// Aplican a nombres y direcciones ("MARIA DE LA CRUZ", "BARRIO DE SAN JOSE").
export const CUSTOMER_PARTICLES: Set<string> = new Set([
    "de", "del", "la", "las", "el", "los", "y", "a", "al", "con"
]);

// Abreviaturas de nombres y apellidos → palabra completa
export const NAME_ABBREVIATIONS: Record<string, string> = {
    "ma": "maria",
    "fco": "francisco",
    "vqz": "vazquez",
    "glez": "gonzalez",
    "hdez": "hernandez",
    "mtz": "martinez"
};

// Abreviaturas de direcciones → palabra completa
export const ADDRESS_ABBREVIATIONS: Record<string, string> = {
    "av": "avenida",
    "c": "calle",
    "cjon": "callejon",
    "col": "colonia",
    "brr": "barrio",
    "bo": "barrio",
    "cto": "circuito",
    "fracc": "fraccionamiento",
    "pte": "poniente",
    "ote": "oriente",
    "nte": "norte",
    "sta": "santa",
    "sto": "santo",
    "lt": "lote",
    "mz": "manzana",
    "chis": "chiapas"
};

// Palabras de dirección que no aportan para comparar: se descartan
export const ADDRESS_IGNORED_WORDS: Set<string> = new Set([
    "s/n", "sn", "sin", "numero", "num", "no"
]);

// Teléfonos de relleno: se marcan PLACEHOLDER_PHONE y no se usan para comparar
export const PLACEHOLDER_PHONES: Set<string> = new Set([
    "0000000000", "9999999999", "1111111111", "1234567890"
]);

// Dígitos que debe tener un teléfono válido
export const PHONE_LENGTH: number = 10;