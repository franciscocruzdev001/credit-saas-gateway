export interface ParsedCustomer {
    /**
     * Números de la dirección
     */
    addressNumbers: string[];
    /**
     * Palabras normalizadas de la dirección, sin partículas
     */
    addressWords: string[];
    /**
     * Nombre completo como lo escribieron (con partículas), para mostrarlo
     */
    displayName: string;
    /**
     * Palabras normalizadas de nombre + apellidos, sin partículas (se comparan)
     */
    nameWords: string[];
    /**
     * Teléfono válido de 10 dígitos; vacío si no hay, es de relleno o es inválido
     */
    phone: string;
}
