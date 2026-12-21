// Tipo de cada pieza (token) que el lexer saca de los datos de un cliente
export enum CustomerTokenTypeEnum {
    // Palabra del nombre o apellido: "maria", "castro"
    NAME_WORD = "nameWord",
    // Palabra de unión en nombres: "de", "la", "del", "los" — se ignora al comparar
    PARTICLE = "particle",
    // Palabra de la dirección ya normalizada: "callejon", "santa", "rosa"
    ADDRESS_WORD = "addressWord",
    // Número dentro de la dirección: "12", "20"
    NUMBER = "number",
    // Teléfono válido de 10 dígitos
    PHONE = "phone",
    // Teléfono de relleno (0000000000, 9999999999) — no sirve para comparar
    PLACEHOLDER_PHONE = "placeholderPhone",
    // Lo que no se pudo clasificar: teléfono con 11 dígitos, símbolos raros
    INVALID = "invalid"
}
