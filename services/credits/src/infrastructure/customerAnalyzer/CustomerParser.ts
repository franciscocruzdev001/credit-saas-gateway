import { CustomerToken } from "../../types/CustomerToken";
import { ParsedCustomer } from "../../types/ParsedCustomer";
import { CustomerTokenTypeEnum } from "../CustomerTokenTypeEnum";
import { CustomerFieldEnum } from "../CustomerFieldEnum";

// Parser de clientes: acomoda los tokens del lexer en la estructura
// que usa el semantic para comparar.

// De todos los tokens, regresa solo los de los campos y tipos que se piden
const filterTokens = (tokens: CustomerToken[], fields: CustomerFieldEnum[], types: CustomerTokenTypeEnum[]): CustomerToken[] =>
    tokens.filter((token: CustomerToken) =>
        fields.includes(token.field as CustomerFieldEnum) && types.includes(token.type as CustomerTokenTypeEnum)
    );

// Punto de entrada: arma el cliente ordenado para comparar.
export const parseCustomer = (tokens: CustomerToken[]): ParsedCustomer => {
    const nameFields: CustomerFieldEnum[] = [CustomerFieldEnum.NAME, CustomerFieldEnum.LAST_NAME];
    const phoneToken: CustomerToken | undefined = filterTokens(tokens, [CustomerFieldEnum.PHONE_NUMBER], [CustomerTokenTypeEnum.PHONE])[0];

    return {
        // Nombre completo como lo escribieron, con partículas ("MARÍA DEL ROSARIO CASTRO")
        displayName: filterTokens(tokens, nameFields, [CustomerTokenTypeEnum.NAME_WORD, CustomerTokenTypeEnum.PARTICLE, CustomerTokenTypeEnum.INVALID])
            .map((token: CustomerToken) => token.original)
            .join(" "),
        // name y lastName juntos: da igual cómo los partió la DB
        nameWords: filterTokens(tokens, nameFields, [CustomerTokenTypeEnum.NAME_WORD]).map((token: CustomerToken) => token.value),
        addressWords: filterTokens(tokens, [CustomerFieldEnum.ADDRESS], [CustomerTokenTypeEnum.ADDRESS_WORD]).map((token: CustomerToken) => token.value),
        addressNumbers: filterTokens(tokens, [CustomerFieldEnum.ADDRESS], [CustomerTokenTypeEnum.NUMBER]).map((token: CustomerToken) => token.value),
        // Solo un teléfono válido sirve para comparar (relleno e inválidos quedan fuera)
        phone: phoneToken ? phoneToken.value : ""
    };
};
