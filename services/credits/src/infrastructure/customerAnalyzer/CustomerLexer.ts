import { get } from "lodash";
import { Contact } from "../../types/Customers";
import { CustomerToken } from "../../types/CustomerToken";
import { CustomerTokenTypeEnum } from "../CustomerTokenTypeEnum";
import { CustomerFieldEnum } from "../CustomerFieldEnum";
import {
    ADDRESS_ABBREVIATIONS,
    ADDRESS_IGNORED_WORDS,
    CUSTOMER_PARTICLES,
    NAME_ABBREVIATIONS,
    PHONE_LENGTH,
    PLACEHOLDER_PHONES
} from "../catalogs/CustomerDictionaryCatalog";

// Lexer de clientes: convierte los datos de contacto en una lista de tokens
// (una ficha por palabra) normalizados y categorizados.

// Normaliza un texto: minúsculas, sin acentos (ñ, n), sin signos, sin espacios dobles.
// Conserva "/" para reconocer "s/n".
export const normalizeText = (text: string): string =>
    text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9/\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

// Parte el texto original en palabras y devuelve cada una con su versión normalizada.
// Una palabra puede dar varias si traía signos en medio ("JUAN.PEREZ" → "juan", "perez").
const splitWords = (text: string): { original: string, value: string }[] =>
    text
        .split(/\s+/)
        .flatMap((original: string) =>
            normalizeText(original)
                .split(" ")
                .filter((value: string) => value !== "")
                .map((value: string) => ({ original, value }))
        );

// Nombre y apellidos: partícula, palabra con números (inválida) o palabra de nombre.
const tokenizeName = (text: string, field: CustomerFieldEnum): CustomerToken[] =>
    splitWords(text).map(({ original, value }) => ({
        type: CUSTOMER_PARTICLES.has(value) ? CustomerTokenTypeEnum.PARTICLE :
            /\d/.test(value) ? CustomerTokenTypeEnum.INVALID :
                CustomerTokenTypeEnum.NAME_WORD,
        value: NAME_ABBREVIATIONS[value] ?? value,
        original,
        field
    }));

// Dirección: descarta palabras sin valor ("s/n"), números ("12", "3a" → "3"),
// partículas y palabras de dirección con abreviaturas expandidas.
const tokenizeAddress = (text: string): CustomerToken[] =>
    splitWords(text)
        .filter(({ value }) => !ADDRESS_IGNORED_WORDS.has(value))
        .map(({ original, value }) => {
            const ordinalNumber: RegExpMatchArray | null = value.match(/^(\d+)[a-z]{0,2}$/); 
            return ordinalNumber ? {
                type: CustomerTokenTypeEnum.NUMBER,
                value: ordinalNumber[1] ?? value,
                original,
                field: CustomerFieldEnum.ADDRESS
            } : {
                type: CUSTOMER_PARTICLES.has(value) ? CustomerTokenTypeEnum.PARTICLE : CustomerTokenTypeEnum.ADDRESS_WORD,
                value: ADDRESS_ABBREVIATIONS[value] ?? value,
                original,
                field: CustomerFieldEnum.ADDRESS
            };
        });

// Teléfono: solo dígitos, sin lada de país (+52). Relleno, válido (10 dígitos) o inválido.
const tokenizePhone = (text: string): CustomerToken[] => {
    const onlyDigits: string = text.replace(/\D/g, "");
    const digits: string = onlyDigits.length === PHONE_LENGTH + 2 && onlyDigits.startsWith("52") ?
        onlyDigits.slice(2) : onlyDigits;

    if (digits === "") return [];

    return [{
        // Relleno: de la lista o el mismo dígito repetido (5555555555)
        type: PLACEHOLDER_PHONES.has(digits) || /^(\d)\1+$/.test(digits) ? CustomerTokenTypeEnum.PLACEHOLDER_PHONE :
            digits.length === PHONE_LENGTH ? CustomerTokenTypeEnum.PHONE :
                CustomerTokenTypeEnum.INVALID,
        value: digits,
        original: text,
        field: CustomerFieldEnum.PHONE_NUMBER
    }];
};

// Punto de entrada: todos los tokens de un cliente, campo por campo.
export const tokenizeCustomer = (contact: Contact): CustomerToken[] => [
    ...tokenizeName(get(contact, "name", ""), CustomerFieldEnum.NAME),
    ...tokenizeName(get(contact, "lastName", ""), CustomerFieldEnum.LAST_NAME),
    ...tokenizeAddress(get(contact, "address", "")),
    ...tokenizePhone(get(contact, "phoneNumber", ""))
];