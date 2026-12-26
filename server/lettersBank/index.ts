export * from './types.ts';
import { unpackLettersRows, type LettersQuestion } from './types.ts';
import { GROUP_1_ROWS } from './group1.ts';
import { GROUP_2_ROWS } from './group2.ts';
import { GROUP_3_ROWS } from './group3.ts';
import { GROUP_4_ROWS } from './group4.ts';
import { GROUP_5_ROWS } from './group5.ts';
import { GROUP_6_ROWS } from './group6.ts';
import { GROUP_7_ROWS } from './group7.ts';

export const ZAMO_LETTERS_BANK: LettersQuestion[] = [
  ...unpackLettersRows(GROUP_1_ROWS),
  ...unpackLettersRows(GROUP_2_ROWS),
  ...unpackLettersRows(GROUP_3_ROWS),
  ...unpackLettersRows(GROUP_4_ROWS),
  ...unpackLettersRows(GROUP_5_ROWS),
  ...unpackLettersRows(GROUP_6_ROWS),
  ...unpackLettersRows(GROUP_7_ROWS),
];
