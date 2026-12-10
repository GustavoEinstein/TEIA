import Swal from "sweetalert2"

function themeColors() {
  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark")
  return {
    background: isDark ? "#1B2A26" : "#FAF7F0",
    color: isDark ? "#F3EFE5" : "#263C36",
  }
}

// Objeto que concentra todos os pop-ups do sistema T.E.I.A.
export const Alert = {
  // 1. POP-UP DE SUCESSO
  sucesso: (titulo, texto) => {
    return Swal.fire({
      ...themeColors(),
      icon: "success",
      title: titulo,
      text: texto,
      confirmButtonColor: "#762F3D",
      timer: 2500,
    })
  },

  // 2. POP-UP DE ERRO
  erro: (titulo = "Ops...", texto = "Ocorreu um erro inesperado.") => {
    return Swal.fire({
      ...themeColors(),
      icon: "error",
      title: titulo,
      text: texto,
      confirmButtonColor: "#762F3D",
    })
  },

  // 3. POP-UP DE AVISO/ATENÇÃO
  aviso: (titulo, texto) => {
    return Swal.fire({
      ...themeColors(),
      icon: "warning",
      title: titulo,
      text: texto,
      confirmButtonColor: "#B08752",
    })
  },

  // 4. CONFIRMAÇÃO DE AÇÃO POSITIVA
  confirmarAcao: async (titulo, texto, textoBotao = "Sim, continuar") => {
    const result = await Swal.fire({
      ...themeColors(),
      title: titulo,
      text: texto,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#263C36",
      cancelButtonColor: "#7C8D87",
      confirmButtonText: textoBotao,
      cancelButtonText: "Cancelar",
    })
    return result.isConfirmed
  },

  // 5. CONFIRMAÇÃO DE EXCLUSÃO/REJEIÇÃO
  confirmarExclusao: async (titulo, texto) => {
    const result = await Swal.fire({
      ...themeColors(),
      title: titulo || "Você tem certeza?",
      text: texto || "Esta ação não pode ser desfeita!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#762F3D",
      cancelButtonColor: "#7C8D87",
      confirmButtonText: "Sim, excluir!",
      cancelButtonText: "Cancelar",
    })
    return result.isConfirmed
  },

  // 6. TOAST DISCRETO NO CANTO SUPERIOR
  toast: (mensagem, icon = "success") => {
    return Swal.fire({
      ...themeColors(),
      toast: true,
      position: "top-end",
      icon,
      title: mensagem,
      showConfirmButton: false,
      timer: 2800,
      timerProgressBar: true,
    })
  },
}
