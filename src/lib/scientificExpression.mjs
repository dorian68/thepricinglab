import { normCdf, normPdf } from './blackScholes.mjs';

const FUNCTIONS = {
  sqrt: Math.sqrt, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs, N: normCdf, phi: normPdf,
};
const CONSTANTS = { pi: Math.PI, e: Math.E };
const TOKEN = /\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]+|[+\-*/^()]/y;

export function evaluateScientificExpression(expression) {
  if (typeof expression !== 'string' || expression.length > 240) throw new Error('Use an expression of up to 240 characters.');
  const input = expression.replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/φ/g, 'phi');
  const tokens = [];
  for (let cursor = 0; cursor < input.length;) {
    TOKEN.lastIndex = cursor;
    const token = TOKEN.exec(input);
    if (!token) throw new Error('Unexpected character at position ' + (cursor + 1) + '.');
    cursor = TOKEN.lastIndex;
    if (token[0].trim()) tokens.push(token[0]);
  }
  if (!tokens.length) throw new Error('Enter a mathematical expression.');
  if (tokens.length > 120) throw new Error('Use an expression of up to 120 terms and operators.');
  let index = 0;
  const take = value => {
    if (tokens[index] !== value) return false;
    index += 1;
    return true;
  };
  const finite = value => {
    if (!Number.isFinite(value)) throw new Error('The expression has no finite real result.');
    return value;
  };
  function group(depth) {
    if (depth > 24) throw new Error('This expression is nested too deeply.');
    const value = sum(depth);
    if (!take(')')) throw new Error('Missing closing parenthesis.');
    return value;
  }
  function primary(depth) {
    if (take('(')) return group(depth + 1);
    const token = tokens[index++];
    if (!token) throw new Error('The expression is incomplete.');
    if (/^[\d.]/.test(token)) return finite(Number(token));
    if (Object.hasOwn(CONSTANTS, token)) return CONSTANTS[token];
    if (!Object.hasOwn(FUNCTIONS, token)) throw new Error('Unsupported term: ' + token + '.');
    if (!take('(')) throw new Error('Use parentheses after ' + token + '.');
    return finite(FUNCTIONS[token](group(depth + 1)));
  }
  function unary(depth) {
    if (depth > 24) throw new Error('This expression is nested too deeply.');
    if (take('+')) return unary(depth + 1);
    if (take('-')) return -unary(depth + 1);
    const base = primary(depth);
    return take('^') ? finite(base ** unary(depth + 1)) : base;
  }
  function product(depth) {
    let value = unary(depth);
    while (tokens[index] === '*' || tokens[index] === '/') {
      const operator = tokens[index++];
      const right = unary(depth);
      if (operator === '/' && right === 0) throw new Error('Division by zero is undefined.');
      value = finite(operator === '*' ? value * right : value / right);
    }
    return value;
  }
  function sum(depth) {
    let value = product(depth);
    while (tokens[index] === '+' || tokens[index] === '-') {
      const operator = tokens[index++];
      const right = product(depth);
      value = finite(operator === '+' ? value + right : value - right);
    }
    return value;
  }
  const value = sum(0);
  if (index !== tokens.length) throw new Error('Use an explicit operator between terms.');
  return value;
}
