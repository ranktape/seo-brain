/** Links against people, on websites that show their visitors in public: bun studies/links-and-people/count.ts */
import data from './data.json';

let pairs = 0;
let wrong = 0;
for (let i = 0; i < data.length; i++)
  for (let j = i + 1; j < data.length; j++) {
    const [a, b] = [data[i]!, data[j]!];
    // Less than twice the people is too close to call one of them the winner.
    if (Math.max(a.people / b.people, b.people / a.people) < 10 ** 0.3 || a.strength === b.strength) continue;
    pairs++;
    if (a.people > b.people !== a.strength > b.strength) wrong++;
  }
console.log(`${data.length} websites, ${pairs} pairs where one had at least twice the people.`);
console.log(`In ${wrong} of them (${Math.round((100 * wrong) / pairs)}%) the one with the stronger links had fewer people.`);
