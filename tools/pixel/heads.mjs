// Head cels in local pixel coordinates. Eyes and beaks are drawn separately.
// x: ink, w/u/a: white and shadow, o/O/t: coat, p/r: inner ear and cheeks.
export const faces = {
  puppy: {
    eyes: [10, 17, 11],
    pivot: [11, 14],
    ears: 8,
    art: `
..............xx
.............xoox
............xoooox
...........xooaaoox
...xxxxxx..xoaauuox
..xooooooxxooaauuox
.xooaaaaooowwoaaaoox
xooauuuaooowwwoooox
.xoouuaooooowwwoooox
..xoouoooooouwwoooox
...xoooooooouwwoooox
....xoooooooawwwwwwwx
....xooooooauwwwwwwwx
.....xoooouuwwwkkwwwx
.....xooouwwwwwkkwwwx
.....xoouwwwkwwwwwkx
......xouwwwwkkkkkx
.......xuuwwwkpppkx
........xuuwwwkkkx
.........xauuuuux
..........xxxxxx`,
  },
  cat: {
    eyes: [12, 21, 11],
    pivot: [15, 12],
    ears: 5,
    art: `
........xx...........xx
.......xOOxx.......xxOOx
.......xOoooxxxxxxxoooOx
.......xoowoooootootooox
......xOoppoooootootowwox
......xOopproooooooooopox
......xOorroooooowwoooorx
.....xOOoooooooowwwwooooox
.....xOootoooooowwwwooooox
.....xOotttoooowwwwwwoooox
.....xOoooooooowwwwwwoowox
.....xOoottoooowwwwwwoowox
......xsoooooowwwwwwwoowox
......xsooppwwwwKKKwwwwppx
.......xswwwwwwwwKwwwwwwx
........xwwwwwKwKwKwKwwx
.........xuuwwwKKwKKwwx
.........xxxxuuwwwwxxx
.............xxxxxx`,
  },
  bunny: {
    eyes: [11, 21, 16],
    pivot: [15, 17],
    ears: 9,
    art: `
.........xxx......xxx
........xwwwx....xwwwx
.......xwwwwwx..xwuwwx
.......xwwrpwx..xwrpwwx
.......xwwrpwx..xwrpwwx
.......xwwrpwwxxwwrpwwx
.......xwwrpwwxxwwrpwux
........xwrpwwwxwwppwux
........xuwpwwwwwupwwx
........xwwwwwwwwwwwwx
.......xwwwwwwwwwwwwwwx
......xwwwwwwwwwwwwwwwwx
.....xwwwwwwwwwwwwwwwwwwx
.....xwwwwwwwwwwwwwwwwwwx
.....xwwwwwwwwwwwwwwwwwwx
....xwwwwwwwwwwwwwwwwwwwwx
....xwwwwwwwwwwwwwwwwwwwwx
....xwwwwwwwwwwwwwwwwwwwwx
....xwuupppwwwwwrrwwwwwppx
.....xuuuppwwwwwkkwwwwwpx
......xuuwwwwwkkwwkkwwwx
.......xauuuwwwwwwwwuux
........xxxxxxxxxxxxx`,
  },
  panda: {
    eyes: [12, 23, 11],
    pivot: [15, 12],
    ears: 6,
    art: `
....xxxxx...........xxxxx
...xOOOOoxxxxxxxxxxxoOOOOx
..xOoooOowwwwwwwwwwwooooOox
..xOooswwwwwwwwwwwwwwwsooox
..xooswwwwwwwwwwwwwwwwwsoox
..xoswwwwwwwwwwwwwwwwwwwsox
...xwwwwwwwwwwwwwwwwwwwwwx
...xwwwwwwwwwwwwwwwwwwwwwwx
..xwwwwwwwooooowwwwwwwoooowx
..xwwwwwwoooooowwwwwwwoooosx
..xwwwwwooooooowwwwwwooooosx
..xwwwwwooooooowwwwwwooooosx
..xwwwwwoosooowwwkkkwwoooswx
..xwwwwwwossowwwwwkwwwwoswwx
...xwwwwwpppwwwwkwkwkwwpppx
....xuuwwwwwwwwwwkkkwwwwwx
.....xuuuuwwwwwwwwwwwwuux
......xosauuuuuuuuuuuasx
........xxxxxxxxxxxxxx`,
  },
  chick: {
    eyes: [11, 21, 10],
    pivot: [14, 12],
    ears: 3,
    art: `
...........xx...xx
..........xOOxxxOOx
...........xOOooox
........xxxxoooooxxx
......xxOOOOOOooooooxx
.....xOOOOOooooooooooox
....xOOOooooooooooooooox
...xOOoooooooooooooooooox
...xOOoooooooooooooooooox
..xOOoooooooooooooooooooox
..xOOoooooooooooooooooooox
..xOooooooooooooooooooooox
..xOooopppooooooooooooppox
...xooopppooooooooooopppox
....xooooooooooooooooooox
.....xooooooooooooooooox
......xooooooooooooooox
.......xxoooooooooooxx
.........xxxxxxxxxxx`,
  },
};
