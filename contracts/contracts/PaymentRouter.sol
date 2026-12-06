// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title PaymentRouter
/// @notice Único contrato que a tesouraria (conta Bloxchain) chama para pagar faturas.
///         O Bloxchain decide QUEM pode pedir a chamada; este contrato decide O QUE pode ser pago:
///         recebedor aprovado, token aceito pelo recebedor, tetos e fatura sem repetição.
///         Em swaps, o calldata vem da API da Uniswap e NÃO é confiável: a guarda confere o saldo recebido.
contract PaymentRouter is ReentrancyGuard {
    using SafeERC20 for IERC20;

    error OnlyTreasury();
    error PayeeNotApproved(address payee);
    error TokenNotAccepted(address payee, address token);
    error InvoiceAlreadyPaid(bytes32 invoiceId);
    error LimitNotSet(address token);
    error ExceedsPerPaymentCap(uint256 amount, uint256 cap);
    error ExceedsDailyCap(uint256 spentAfter, uint256 cap);
    error SwapTargetNotAllowed(address target);
    error SwapFailed(bytes reason);
    error InsufficientOutput(uint256 received, uint256 minOut);
    error ZeroAddress();

    event PayeeApproved(address indexed payee, bytes32 indexed ensNode, address[] tokens);
    event PayeeRevoked(address indexed payee);
    event LimitsSet(address indexed token, uint256 maxPerPayment, uint256 dailyCap);
    event Paid(
        bytes32 indexed invoiceId,
        address indexed payee,
        address tokenIn,
        uint256 amountIn,
        address tokenOut,
        uint256 amountOut
    );

    struct Payee {
        bool approved;
        bytes32 ensNode; // registro de auditoria do nome ENS no momento da aprovação
    }

    /// @notice Conta Bloxchain que governa este router (única autorizada a chamar).
    address public immutable treasury;

    mapping(address => Payee) public payees;
    mapping(address => mapping(address => bool)) public acceptsToken;
    mapping(address => uint256) public maxPerPayment; // por tokenIn
    mapping(address => uint256) public dailyCap; // por tokenIn
    mapping(address => mapping(uint256 => uint256)) public spentOnDay; // tokenIn => dia => gasto
    mapping(bytes32 => bool) public invoicePaid;
    mapping(address => bool) public swapTargetAllowed;

    modifier onlyTreasury() {
        if (msg.sender != treasury) revert OnlyTreasury();
        _;
    }

    constructor(address treasury_, address[] memory swapTargets) {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        for (uint256 i = 0; i < swapTargets.length; i++) {
            swapTargetAllowed[swapTargets[i]] = true;
        }
    }

    // ───────────────────────── governança (via conta Bloxchain) ─────────────────────────

    function approvePayee(address payee, bytes32 ensNode, address[] calldata tokens) external onlyTreasury {
        if (payee == address(0)) revert ZeroAddress();
        payees[payee] = Payee({approved: true, ensNode: ensNode});
        for (uint256 i = 0; i < tokens.length; i++) {
            acceptsToken[payee][tokens[i]] = true;
        }
        emit PayeeApproved(payee, ensNode, tokens);
    }

    function revokePayee(address payee) external onlyTreasury {
        delete payees[payee];
        emit PayeeRevoked(payee);
    }

    function setLimits(address token, uint256 maxPerPayment_, uint256 dailyCap_) external onlyTreasury {
        maxPerPayment[token] = maxPerPayment_;
        dailyCap[token] = dailyCap_;
        emit LimitsSet(token, maxPerPayment_, dailyCap_);
    }

    // ───────────────────────────── pagamento ─────────────────────────────

    /// @param swapTarget contrato de swap permitido (ignorado quando tokenIn == tokenOut)
    /// @param swapData   calldata do swap (API da Uniswap); o destinatário do swap deve ser este contrato
    function pay(
        bytes32 invoiceId,
        address payee,
        address tokenIn,
        uint256 amountIn,
        address tokenOut,
        uint256 minOut,
        address swapTarget,
        bytes calldata swapData
    ) external onlyTreasury nonReentrant returns (uint256 amountOut) {
        if (!payees[payee].approved) revert PayeeNotApproved(payee);
        if (!acceptsToken[payee][tokenOut]) revert TokenNotAccepted(payee, tokenOut);
        if (invoicePaid[invoiceId]) revert InvoiceAlreadyPaid(invoiceId);
        invoicePaid[invoiceId] = true;

        _enforceCaps(tokenIn, amountIn);

        if (tokenIn == tokenOut) {
            IERC20(tokenIn).safeTransferFrom(treasury, payee, amountIn);
            amountOut = amountIn;
        } else {
            if (!swapTargetAllowed[swapTarget]) revert SwapTargetNotAllowed(swapTarget);

            IERC20(tokenIn).safeTransferFrom(treasury, address(this), amountIn);
            uint256 outBefore = IERC20(tokenOut).balanceOf(address(this));

            IERC20(tokenIn).forceApprove(swapTarget, amountIn);
            (bool ok, bytes memory ret) = swapTarget.call(swapData);
            IERC20(tokenIn).forceApprove(swapTarget, 0);
            if (!ok) revert SwapFailed(ret);

            amountOut = IERC20(tokenOut).balanceOf(address(this)) - outBefore;
            if (amountOut < minOut) revert InsufficientOutput(amountOut, minOut);

            IERC20(tokenOut).safeTransfer(payee, amountOut);

            uint256 leftover = IERC20(tokenIn).balanceOf(address(this));
            if (leftover > 0) IERC20(tokenIn).safeTransfer(treasury, leftover);
        }

        emit Paid(invoiceId, payee, tokenIn, amountIn, tokenOut, amountOut);
    }

    function _enforceCaps(address tokenIn, uint256 amountIn) private {
        uint256 perPay = maxPerPayment[tokenIn];
        uint256 daily = dailyCap[tokenIn];
        if (perPay == 0 || daily == 0) revert LimitNotSet(tokenIn);
        if (amountIn > perPay) revert ExceedsPerPaymentCap(amountIn, perPay);
        uint256 day = block.timestamp / 1 days;
        uint256 spentAfter = spentOnDay[tokenIn][day] + amountIn;
        if (spentAfter > daily) revert ExceedsDailyCap(spentAfter, daily);
        spentOnDay[tokenIn][day] = spentAfter;
    }
}
