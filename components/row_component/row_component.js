/* DOM-only row layout component. Data and persistence are owned by the caller. */
(function(g){'use strict';g.FRBRowComponent={render(children){const node=document.createElement('span');node.className='frb-layout-row';node.append(...children);return node;}};})(window);
