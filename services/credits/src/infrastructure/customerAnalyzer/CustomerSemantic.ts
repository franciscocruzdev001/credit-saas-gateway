import { ParsedCustomer } from "../../types/ParsedCustomer";
import { CustomerDuplicateMatch } from "../../types/CustomerDuplicateMatch";
import { CustomerIssueSeverityEnum } from "../CustomerIssueSeverityEnum";
import { MAX_TYPO_DISTANCE, MIN_NAME_WORDS, MIN_WORD_LENGTH_FOR_TYPO } from "../catalogs/CustomerDuplicateCatalog";

// Semantic de clientes: compara un cliente nuevo (ya parseado) contra los existentes
// y dice cuáles parecen ser la misma persona.
//   nombre idéntico, cualquier teléfono → ERROR   (ya existe)
//   nombre parecido + mismo teléfono    → ERROR   (ya existe)
//   nombre distinto                     → nada    se crea nuevo 

// Distancia de Levenshtein: cuántas letras hay que cambiar, quitar o poner para pasar de a a b
const levenshtein = (a: string, b: string): number => {
    let previous: number[] = Array.from({ length: b.length + 1 }, (_, index: number) => index);
    for (let i = 1; i <= a.length; i++) {
        const current: number[] = [i];
        for (let j = 1; j <= b.length; j++) {
            current[j] = Math.min(
                (previous[j] ?? 0) + 1,
                (current[j - 1] ?? 0) + 1,
                (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        }
        previous = current;
    }
    return previous[b.length] ?? 0;
};

// Dos palabras coinciden si son iguales, o si son largas y solo difieren en un error de dedo
//por ejepmplo no son identicas pero las dos tienen 4 palabras o mas y solo les falata 1 para ser iguales regresa true 
const wordsMatch = (a: string, b: string): boolean =>
    a === b || (
        Math.min(a.length, b.length) >= MIN_WORD_LENGTH_FOR_TYPO &&
        levenshtein(a, b) <= MAX_TYPO_DISTANCE
    );

// Mismo nombre: cada palabra del nombre más corto tiene su pareja en el otro, sin importar el orden
// ("olga socorro aquino" = "olga socorro martinez aquino"). Cada palabra se empareja una sola vez.
const sameName = (wordsA: string[], wordsB: string[]): boolean => {
    const [shorter, longer] = wordsA.length <= wordsB.length ? [wordsA, wordsB] : [wordsB, wordsA];
    if (shorter.length < MIN_NAME_WORDS) return false;

    const pending: string[] = [...longer];
    return shorter.every((word: string) => {
        const index: number = pending.findIndex((candidate: string) => wordsMatch(word, candidate));
        if (index === -1) return false;
        pending.splice(index, 1);
        return true;
    });
};

// Nombre idéntico: exactamente las mismas palabras (ya normalizadas), sin importar el orden.
// Se exige el mínimo de palabras para que nombres vacíos o de una sola palabra no coincidan.
const sameNameExact = (wordsA: string[], wordsB: string[]): boolean => {
    if (wordsA.length < MIN_NAME_WORDS || wordsA.length !== wordsB.length) return false;

    const sortedA: string[] = [...wordsA].sort();
    const sortedB: string[] = [...wordsB].sort();

    return sortedA.every((word: string, index: number) => word === sortedB[index]);
};

// Compara un cliente nuevo contra uno existente
const compareCustomers = (newCustomer: ParsedCustomer, customerId: string, existing: ParsedCustomer): CustomerDuplicateMatch | undefined => {
    const exactName: boolean = sameNameExact(newCustomer.nameWords, existing.nameWords);
    const similarName: boolean = exactName || sameName(newCustomer.nameWords, existing.nameWords);

    if (!similarName) return undefined;

    // Solo cuenta si los dos tienen un teléfono válido (relleno e inválidos llegan vacíos)
    const samePhone: boolean = newCustomer.phone !== "" && newCustomer.phone === existing.phone;

    return {
        customerId,
        displayName: existing.displayName,
        // Nombre idéntico → ERROR sin importar el teléfono; nombre parecido → ERROR solo con el mismo teléfono
        severity: exactName || samePhone ? CustomerIssueSeverityEnum.ERROR : CustomerIssueSeverityEnum.WARNING,
        reasons: [exactName ? "nombre idéntico" : "nombre parecido", ...samePhone ? ["mismo teléfono"] : []]
    };
};

// Punto de entrada: parecidos del cliente nuevo entre los candidatos (customerId → cliente parseado),
// primero los ERROR (ya existe) y después los WARNING (posibles).
export const findDuplicateCustomers = (
    newCustomer: ParsedCustomer,
    candidates: Record<string, ParsedCustomer>
): CustomerDuplicateMatch[] =>
    Object.entries(candidates)
        .map(([customerId, existing]) => compareCustomers(newCustomer, customerId, existing))
        .filter((match): match is CustomerDuplicateMatch => match !== undefined)
        .sort((a: CustomerDuplicateMatch, b: CustomerDuplicateMatch) =>
            Number(b.severity === CustomerIssueSeverityEnum.ERROR) - Number(a.severity === CustomerIssueSeverityEnum.ERROR)
        );
        
