export interface CustomerDuplicateMatch {
    /**
     * Id del cliente existente que se parece al nuevo
     */
    customerId: string;
    /**
     * Nombre completo del cliente existente, como está guardado
     */
    displayName: string;
    /**
     * Por qué se parecen, para mostrarlo en la app ("mismo nombre", "mismo teléfono")
     */
    reasons: string[];
    /**
     * error: mismo nombre y mismo teléfono (ya existe); warning: mismo nombre, otro teléfono o
     * sin teléfono (posible duplicado)
     */
    severity: string;
}
